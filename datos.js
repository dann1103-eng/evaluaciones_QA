// Conexión con Supabase: sesión, perfil y tablas (people, evals, questions, grupos, listas, revisiones).
// Cada fila es { id, data }. La base decide qué filas ve y cambia cada usuario.
const Datos = (() => {
  const listo = !!(CONFIG.url && CONFIG.clave);
  const sb = listo ? supabase.createClient(CONFIG.url, CONFIG.clave) : null;
  const CADA = 60000, PAGINA = 1000;
  const tablas = {};
  let perfil = null;

  const falla = e => Object.assign(new Error(e.message || 'Error de conexión'), { code: e.code === '42501' || e.code === '23514' ? 'invalid_argument' : e.code || 'unavailable' });
  const tabla = n => tablas[n] ||= { filas: new Map(), oyentes: [], ultima: '', cargada: false };

  function avisar(n) {
    const t = tabla(n);
    const docs = [...t.filas.values()].map(f => ({ id: f.id, data: () => f.data, metadata: { fromCache: false, hasPendingWrites: false } }));
    t.oyentes.forEach(o => o.next({ docs, metadata: { fromCache: false, hasPendingWrites: false } }));
  }
  const guardarFila = (n, f) => { const t = tabla(n); t.filas.set(f.id, f); if (f.updated_at > t.ultima) t.ultima = f.updated_at; };

  // Todo la primera vez; después solo lo que cambió, con un minuto de margen.
  async function leer(n) {
    const t = tabla(n), desde = t.cargada ? new Date(Date.parse(t.ultima || 0) - 60000).toISOString() : null;
    let cambio = !t.cargada;
    for (let i = 0; ; i += PAGINA) {
      let q = sb.from(n).select('id,data,updated_at,creado_por').order('id').range(i, i + PAGINA - 1);
      if (desde) q = q.gt('updated_at', desde);
      const { data, error } = await q;
      if (error) throw falla(error);
      for (const f of data) if (t.filas.get(f.id)?.updated_at !== f.updated_at) { guardarFila(n, f); cambio = true; }
      if (data.length < PAGINA) break;
    }
    t.cargada = true;
    if (cambio) avisar(n);
  }
  // Lo que otro usuario borró no viene en los cambios: se compara con los id que siguen en la base.
  async function quitarBorradas(n) {
    const t = tabla(n), antes = [...t.filas.keys()], hay = new Set();
    for (let i = 0; ; i += PAGINA) {
      const { data, error } = await sb.from(n).select('id').order('id').range(i, i + PAGINA - 1);
      if (error) throw falla(error);
      data.forEach(f => hay.add(f.id));
      if (data.length < PAGINA) break;
    }
    const fuera = antes.filter(id => !hay.has(id));
    fuera.forEach(id => t.filas.delete(id)); if (fuera.length) avisar(n);
  }
  async function primera(n) {
    for (const espera of [1000, 3000, 8000, 0]) {
      try { return await leer(n); }
      catch (e) { if (!espera) return tabla(n).oyentes.forEach(o => o.error?.(e)); await new Promise(ok => setTimeout(ok, espera)); }
    }
  }
  const repasar = () => { if (document.visibilityState === 'visible' && perfil) Object.keys(tablas).filter(n => tablas[n].cargada).forEach(n => leer(n).then(() => quitarBorradas(n)).catch(() => {})); };

  function doc(ruta) {
    const [n, id] = ruta.split('/');
    return {
      id,
      async set(data) {
        const cambiar = () => sb.from(n).update({ data }).eq('id', id).select('id,data,updated_at,creado_por');
        let r = tabla(n).filas.has(id) ? await cambiar() : await sb.from(n).insert({ id, data }).select('id,data,updated_at,creado_por');
        // Ya existía: era un reintento de algo que sí llegó a guardarse.
        if (r.error?.code === '23505') r = await cambiar();
        if (r.error) throw falla(r.error);
        if (!r.data.length) throw falla({ code: '42501', message: 'Sin permiso' });
        guardarFila(n, r.data[0]); avisar(n);
      },
      async delete() {
        const { data, error } = await sb.from(n).delete().eq('id', id).select('id');
        if (error) throw falla(error);
        if (!data.length) throw falla({ code: '42501', message: 'Sin permiso' });
        tabla(n).filas.delete(id); avisar(n);
      },
    };
  }
  // Borra por grupos y avisa de cada uno, para saber cuántas filas se fueron si falla a medias.
  async function borrar(n, ids, hechas) {
    for (let i = 0; i < ids.length; i += 100) {
      const grupo = ids.slice(i, i + 100), { data, error } = await sb.from(n).delete().in('id', grupo).select('id');
      if (error) throw falla(error);
      if (!data.length && grupo.some(id => tabla(n).filas.has(id))) { await quitarBorradas(n); if (grupo.some(id => tabla(n).filas.has(id))) throw falla({ code: '42501', message: 'Sin permiso' }); }
      grupo.forEach(id => tabla(n).filas.delete(id)); hechas(data.map(f => f.id)); avisar(n);
    }
  }
  const db = {
    doc, borrar,
    collection: n => ({
      doc: (id = crypto.randomUUID()) => doc(`${n}/${id}`),
      onSnapshot(next, error) { tabla(n).oyentes.push({ next, error }); primera(n); },
    }),
  };

  function descargar(nombre, archivo) {
    // Instalada en iPad o iPhone, la descarga normal no deja guardar el archivo: se usa el menú de compartir.
    if (Instalar.instalada && Instalar.apple) {
      const f = new File([archivo], nombre, { type: archivo.type });
      if (navigator.canShare?.({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(archivo); a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // Devuelve null sin sesión, y { rol: '' } si el usuario existe pero nadie le dio permiso.
  async function cargarPerfil() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data, error } = await sb.from('perfiles').select('nombre,rol,area').eq('id', session.user.id).maybeSingle();
    if (error) throw falla(error);
    return perfil = { id: session.user.id, usuario: session.user.email.split('@')[0], nombre: '', rol: '', area: '', ...data };
  }
  // Se entra con usuario, sin correo. Supabase pide uno, así que por dentro cada usuario es usuario@evaluaciones.local, que no existe ni recibe mensajes.
  const limpiarUsuario = u => u.normalize('NFD').replace(/[\u0300-\u036f\s]/g, '').toLowerCase().split('@')[0];
  const DOMINIO = '@evaluaciones.local';
  async function entrar(usuario, password) {
    const email = limpiarUsuario(usuario) + DOMINIO;
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  // Lo atiende la función supabase/functions/usuarios, que revisa que quien pide sea administrador.
  async function usuarios(accion, datos) {
    const { data, error } = await sb.functions.invoke('usuarios', { body: { ...datos, accion } });
    if (error) throw Object.assign(error, { codigo: (await error.context?.json?.().catch(() => null))?.codigo });
    return data;
  }
  async function salir() {
    // En un teléfono compartido no debe quedar nada de quien lo usó antes.
    Object.keys(localStorage).filter(k => k.startsWith('evq-')).forEach(k => localStorage.removeItem(k));
    await sb.auth.signOut({ scope: 'local' }); location.reload();
  }
  async function cambiarClave(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw error; }

  if (listo) {
    setInterval(repasar, CADA);
    document.addEventListener('visibilitychange', repasar);
    sb.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT' && perfil) location.reload(); });
  }
  return { listo, db, descargar, cargarPerfil, entrar, salir, cambiarClave, usuarios, limpiarUsuario, get perfil() { return perfil; }, esMia: (n, id) => tabla(n).filas.get(id)?.creado_por === perfil?.id };
})();
