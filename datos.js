// Conexión con Supabase: sesión, perfil y las tres tablas (people, evals, questions).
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
  async function primera(n) {
    for (const espera of [1000, 3000, 8000, 0]) {
      try { return await leer(n); }
      catch (e) { if (!espera) return tabla(n).oyentes.forEach(o => o.error?.(e)); await new Promise(ok => setTimeout(ok, espera)); }
    }
  }
  const repasar = () => { if (document.visibilityState === 'visible' && perfil) Object.keys(tablas).filter(n => tablas[n].cargada).forEach(n => leer(n).catch(() => {})); };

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
  const db = {
    doc,
    collection: n => ({
      doc: (id = crypto.randomUUID()) => doc(`${n}/${id}`),
      onSnapshot(next, error) { tabla(n).oyentes.push({ next, error }); primera(n); },
    }),
  };

  function descargar({ filename, data }) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' })); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Devuelve null sin sesión, y { rol: '' } si el usuario existe pero nadie le dio permiso.
  async function cargarPerfil() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data, error } = await sb.from('perfiles').select('nombre,rol,area').eq('id', session.user.id).maybeSingle();
    if (error) throw falla(error);
    return perfil = { id: session.user.id, correo: session.user.email, nombre: '', rol: '', area: '', ...data };
  }
  async function entrar(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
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
  return { listo, db, descargar, cargarPerfil, entrar, salir, cambiarClave, get perfil() { return perfil; }, esMia: (n, id) => tabla(n).filas.get(id)?.creado_por === perfil?.id };
})();
