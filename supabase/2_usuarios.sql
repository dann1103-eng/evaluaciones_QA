-- Da permiso a usuarios que ya creaste en Supabase, Authentication, Users.
-- Cambiá los correos y los nombres antes de correrlo. No guardés correos reales en GitHub.
insert into public.perfiles (id, nombre, rol, area)
select u.id, v.nombre, v.rol, v.area
from (values
  ('admin@ejemplo.com',         'Nombre del administrador', 'admin',      ''),
  ('limpieza@ejemplo.com',      'Nombre del supervisor',    'supervisor', 'Limpieza'),
  ('mantenimiento@ejemplo.com', 'Nombre del supervisor',    'supervisor', 'Mantenimiento')
) as v (correo, nombre, rol, area)
join auth.users u on lower(u.email) = lower(v.correo)
on conflict (id) do update set nombre = excluded.nombre, rol = excluded.rol, area = excluded.area;

-- Tiene que salir una fila por usuario. Si falta alguno, su correo no coincide con el de Authentication.
select u.email, p.nombre, p.rol, p.area from public.perfiles p join auth.users u on u.id = p.id order by p.rol, p.area;
