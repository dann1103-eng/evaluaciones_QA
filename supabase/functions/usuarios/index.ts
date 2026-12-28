// Crear y cambiar usuarios desde la app. Corre dentro de Supabase, donde está la clave secreta: nunca llega al navegador.
// Solo responde a quien tiene sesión y es administrador en la tabla perfiles.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const ORIGEN = 'https://dann1103-eng.github.io';
const DOMINIO = '@evaluaciones.local';
const claves = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
const sb = createClient(Deno.env.get('SUPABASE_URL')!, claves.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cabeceras = {
  'Access-Control-Allow-Origin': ORIGEN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};
const responder = (estado: number, datos: unknown) => Response.json(datos, { status: estado, headers: cabeceras });
class Aviso extends Error { constructor(public codigo: string, public estado = 400) { super(codigo); } }
const revisar = <T>({ data, error }: { data: T; error: { code?: string; message: string } | null }): T => {
  if (!error) return data;
  if (error.code === 'email_exists') throw new Aviso('usuario_repetido', 409);
  if (error.code === 'weak_password') throw new Aviso('clave_debil');
  if (error.code === 'user_not_found') throw new Aviso('no_existe', 404);
  throw new Error(error.message);
};

// Nombre, rol y área ya revisados, listos para la tabla perfiles.
function perfil(x: Record<string, unknown>) {
  const nombre = String(x.nombre ?? '').replace(/\s+/g, ' ').trim(), rol = String(x.rol ?? '');
  const area = rol === 'supervisor' ? String(x.area ?? '').trim() : '';
  if (!nombre || nombre.length > 100 || !['admin', 'supervisor'].includes(rol) || (rol === 'supervisor' && !area)) throw new Aviso('datos');
  return { nombre, rol, area };
}
function clave(x: Record<string, unknown>) {
  const c = String(x.clave ?? '');
  if (c.length < 10 || new TextEncoder().encode(c).length > 72) throw new Aviso('clave_debil');
  return c;
}

const acciones: Record<string, (x: Record<string, unknown>, yo: string) => Promise<unknown>> = {
  async listar() {
    const usuarios = [];
    for (let page = 1; ; page++) {
      const { users } = revisar(await sb.auth.admin.listUsers({ page, perPage: 1000 }));
      usuarios.push(...users);
      if (users.length < 1000) break;
    }
    const perfiles = new Map((revisar(await sb.from('perfiles').select('id,nombre,rol,area')) ?? []).map((p) => [p.id, p]));
    return usuarios.map((u) => ({ nombre: '', rol: '', area: '', ...perfiles.get(u.id), id: u.id, usuario: (u.email ?? '').replace(DOMINIO, '') }));
  },
  async crear(x) {
    const p = perfil(x), usuario = String(x.usuario ?? '');
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Aviso('usuario');
    const { user } = revisar(await sb.auth.admin.createUser({ email: usuario + DOMINIO, password: clave(x), email_confirm: true }));
    const { error } = await sb.from('perfiles').insert({ id: user!.id, ...p });
    // Sin perfil no podría entrar a nada: se deshace para poder intentarlo de nuevo.
    if (error) { await sb.auth.admin.deleteUser(user!.id); throw new Error(error.message); }
    return { id: user!.id };
  },
  async editar(x, yo) {
    const id = String(x.id ?? ''), p = perfil(x);
    // Nadie se quita a sí mismo el permiso: así siempre queda un administrador.
    if (id === yo && p.rol !== 'admin') throw new Aviso('uno_mismo');
    if (x.clave) revisar(await sb.auth.admin.updateUserById(id, { password: clave(x) }));
    revisar(await sb.from('perfiles').upsert({ id, ...p }));
    return { id };
  },
  async borrar(x, yo) {
    const id = String(x.id ?? '');
    if (id === yo) throw new Aviso('uno_mismo');
    revisar(await sb.auth.admin.deleteUser(id));
    return { id };
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras });
  try {
    if (req.method !== 'POST') throw new Aviso('metodo', 405);
    const { data } = await sb.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /i, ''));
    if (!data?.user) throw new Aviso('sin_sesion', 401);
    const p = revisar(await sb.from('perfiles').select('rol').eq('id', data.user.id).maybeSingle());
    if (p?.rol !== 'admin') throw new Aviso('sin_permiso', 403);
    const x = await req.json().catch(() => null);
    if (!x || !Object.hasOwn(acciones, x.accion)) throw new Aviso('datos');
    return responder(200, await acciones[x.accion](x, data.user.id));
  } catch (e) {
    if (e instanceof Aviso) return responder(e.estado, { codigo: e.codigo });
    console.error((e as Error).message);
    return responder(500, { codigo: 'error' });
  }
});
