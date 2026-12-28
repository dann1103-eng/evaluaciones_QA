-- Personas ficticias para probar la app antes de cargar datos reales.
insert into public.people (id, data) values
  ('prueba-01', '{"name": "Ana Prueba", "area": "Limpieza", "area2": "", "puesto": "Food court", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-02', '{"name": "Beto Prueba", "area": "Limpieza", "area2": "", "puesto": "Turno tarde", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-03', '{"name": "Carla Prueba", "area": "Mantenimiento", "area2": "", "puesto": "Fontanera", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-04', '{"name": "Diego Prueba", "area": "Mantenimiento", "area2": "", "puesto": "Electricista", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-05', '{"name": "Elsa Prueba", "area": "Seguridad", "area2": "", "puesto": "Grupo 1", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-06', '{"name": "Fredy Prueba", "area": "Estacionamiento", "area2": "", "puesto": "Cajero", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-07', '{"name": "Gloria Prueba", "area": "Servicio al cliente", "area2": "Administración", "puesto": "Kiosko", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}'),
  ('prueba-08', '{"name": "Hugo Prueba", "area": "Administración", "area2": "", "puesto": "Bodega", "sup": false, "cubre": "", "alta": "2026-12-28", "baja": ""}')
on conflict (id) do nothing;

-- Para borrarlas al terminar las pruebas:
-- delete from public.evals where person like 'prueba-%';
-- delete from public.people where id like 'prueba-%';
