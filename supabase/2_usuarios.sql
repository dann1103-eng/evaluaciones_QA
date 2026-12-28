-- Da permiso al primer administrador, que ya creaste en Supabase, Authentication, Users.
-- Los demás se crean dentro de la app, en Usuarios.
-- Cada uno se crea como usuario@evaluaciones.local; aquí va solo el usuario.
-- Cambiá los usuarios y los nombres antes de correrlo. No los guardés en GitHub.
insert into public.perfiles (id, nombre, rol, area)
select u.id, v.nombre, v.rol, v.area
from (values
  ('admin', 'Nombre del administrador', 'admin', '')
) as v (usuario, nombre, rol, area)
join auth.users u on u.email = lower(v.usuario) || '@evaluaciones.local'
on conflict (id) do update set nombre = excluded.nombre, rol = excluded.rol, area = excluded.area;

-- Tiene que salir una fila por usuario. Si falta alguno, su usuario no coincide con el de Authentication.
select split_part(u.email, '@', 1) as usuario, p.nombre, p.rol, p.area from public.perfiles p join auth.users u on u.id = p.id order by p.rol, p.area;
