-- Evaluaciones de calidad: tablas y permisos.
-- Se corre una vez en Supabase, SQL Editor. No borra nada y se puede volver a correr.

create schema if not exists privado;
revoke all on schema privado from public, anon;

-- Quién puede entrar y qué ve. Sin fila aquí, un usuario no ve nada.
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (nombre <> ''),
  rol text not null check (rol in ('admin', 'supervisor')),
  area text not null default '',
  check (rol = 'admin' or area <> '')
);

create table if not exists public.people (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and coalesce(data ->> 'name', '') <> '' and coalesce(data ->> 'area', '') <> ''),
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.evals (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and pg_column_size(data) < 100000
    and coalesce(jsonb_typeof(data -> 'items') = 'array', false)
    and coalesce(jsonb_typeof(data -> 'nota') = 'number' and (data ->> 'nota')::numeric between 0 and 100, false)
    and coalesce(data ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$', false)),
  -- No se puede borrar a una persona que ya tiene evaluaciones: se le da de baja.
  person text not null generated always as (data ->> 'person') stored references public.people (id),
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists evals_person on public.evals (person);

create table if not exists public.questions (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and coalesce(data ->> 'q', '') <> ''),
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default clock_timestamp()
);

-- Grupos de enfoque: reuniones cortas con parte del personal de un área.
create table if not exists public.grupos (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and pg_column_size(data) < 100000
    and coalesce(data ->> 'tema', '') <> '' and coalesce(data ->> 'area', '') <> ''
    and coalesce(jsonb_typeof(data -> 'asistentes') = 'array' and data -> 'asistentes' <> '[]', false)
    and coalesce(data ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$', false)),
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default clock_timestamp()
);

-- Checklists de revisión de cada área, y las revisiones ya hechas. Cada revisión guarda su copia de los puntos.
create table if not exists public.listas (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000
    and coalesce(data ->> 'name', '') <> '' and coalesce(data ->> 'area', '') <> ''
    and coalesce(jsonb_typeof(data -> 'items') = 'array' and data -> 'items' <> '[]', false)),
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default clock_timestamp()
);
create table if not exists public.revisiones (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000
    and coalesce(data ->> 'name', '') <> '' and coalesce(data ->> 'area', '') <> ''
    and coalesce(jsonb_typeof(data -> 'items') = 'array' and data -> 'items' <> '[]', false)
    and coalesce(jsonb_typeof(data -> 'extra') = 'array', false)
    and coalesce(jsonb_typeof(data -> 'nota') = 'number' and (data ->> 'nota')::numeric between 0 and 100, false)
    and coalesce(data ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$', false)),
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default clock_timestamp()
);

-- Funciones de permiso. Corren con privilegios propios para poder leer los perfiles y las personas.
create or replace function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.perfiles where id = auth.uid() and rol = 'admin') $$;

create or replace function privado.mi_area() returns text
language sql stable security definer set search_path = '' as
$$ select area from public.perfiles where id = auth.uid() and rol = 'supervisor' $$;

create or replace function privado.ve_persona(quien text) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.people p where p.id = quien and (select privado.mi_area()) in (p.data ->> 'area', p.data ->> 'area2')) $$;

revoke all on all functions in schema privado from public, anon;
grant usage on schema privado to authenticated;
grant execute on function privado.es_admin(), privado.mi_area(), privado.ve_persona(text) to authenticated;

-- Fecha de cambio, y el nombre del supervisor siempre es el de su perfil: quien evaluó, quien dirigió el grupo, quien agregó la pregunta o quien hizo la revisión.
-- A un grupo solo puede sumar gente que ve; quien ya estaba anotado se queda aunque después cambie de área.
create or replace function privado.al_guardar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare campo text := case tg_table_name when 'evals' then 'evaluador' when 'grupos' then 'dirige' when 'questions' then 'autor' when 'revisiones' then 'revisor' end;
begin
  new.updated_at := clock_timestamp();
  if campo is not null and privado.mi_area() is not null then
    new.data := jsonb_set(new.data, array[campo], to_jsonb((select nombre from public.perfiles where id = auth.uid())));
    if tg_table_name = 'grupos' and jsonb_typeof(new.data -> 'asistentes') = 'array' and exists (
      select 1 from jsonb_array_elements_text(new.data -> 'asistentes') a
      where not privado.ve_persona(a) and not (tg_op = 'UPDATE' and old.data -> 'asistentes' ? a)
    ) then raise exception 'Hay asistentes de otra área' using errcode = '42501'; end if;
  end if;
  return new;
end $$;
revoke all on function privado.al_guardar() from public, anon;

create or replace trigger al_guardar before insert or update on public.people for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.evals for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.questions for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.grupos for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.listas for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.revisiones for each row execute function privado.al_guardar();

-- Sin sesión no hay acceso a nada.
revoke all on public.perfiles, public.people, public.evals, public.questions, public.grupos, public.listas, public.revisiones from public, anon, authenticated;
grant select on public.perfiles, public.people, public.evals, public.questions, public.grupos, public.listas, public.revisiones to authenticated;
-- La función «usuarios» crea y edita perfiles con la clave secreta.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.perfiles to service_role;
grant insert (id, data), update (data), delete on public.people, public.evals, public.questions, public.grupos, public.listas, public.revisiones to authenticated;

alter table public.perfiles enable row level security;
alter table public.people enable row level security;
alter table public.evals enable row level security;
alter table public.questions enable row level security;
alter table public.grupos enable row level security;
alter table public.listas enable row level security;
alter table public.revisiones enable row level security;

drop policy if exists "ver mi perfil" on public.perfiles;
create policy "ver mi perfil" on public.perfiles for select to authenticated using (id = (select auth.uid()));

-- Personal: el administrador todo; el supervisor solo lee el de su área.
drop policy if exists "personal admin" on public.people;
create policy "personal admin" on public.people for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "personal de mi area" on public.people;
create policy "personal de mi area" on public.people for select to authenticated using ((select privado.mi_area()) in (data ->> 'area', data ->> 'area2'));

-- Evaluaciones: el supervisor ve las de su área, crea nuevas y corrige solo las suyas. No borra.
drop policy if exists "evaluaciones admin" on public.evals;
create policy "evaluaciones admin" on public.evals for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "ver evaluaciones de mi area" on public.evals;
create policy "ver evaluaciones de mi area" on public.evals for select to authenticated using (privado.ve_persona(person));
drop policy if exists "evaluar a mi area" on public.evals;
create policy "evaluar a mi area" on public.evals for insert to authenticated with check (privado.ve_persona(data ->> 'person') and creado_por = (select auth.uid()));
drop policy if exists "corregir las mias" on public.evals;
create policy "corregir las mias" on public.evals for update to authenticated using (creado_por = (select auth.uid()) and privado.ve_persona(person)) with check (creado_por = (select auth.uid()) and privado.ve_persona(data ->> 'person'));

-- Preguntas: el supervisor lee las comunes y las de su área, no las que se le hacen a él como supervisor.
-- Agrega nuevas para su área y corrige solo las que él agregó.
drop policy if exists "preguntas admin" on public.questions;
create policy "preguntas admin" on public.questions for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "preguntas de mi area" on public.questions;
create policy "preguntas de mi area" on public.questions for select to authenticated using ((select privado.mi_area()) is not null and (data ->> 'area' = 'Todas' or (select privado.mi_area()) in (data ->> 'area', data ->> 'area2')));
drop policy if exists "agregar preguntas a mi area" on public.questions;
create policy "agregar preguntas a mi area" on public.questions for insert to authenticated with check (data ->> 'area' = (select privado.mi_area()) and coalesce(data ->> 'area2', '') = '' and creado_por = (select auth.uid()));
drop policy if exists "corregir mis preguntas" on public.questions;
create policy "corregir mis preguntas" on public.questions for update to authenticated using (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area())) with check (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area()) and coalesce(data ->> 'area2', '') = '');

-- Grupos de enfoque: el supervisor ve los de su área, registra nuevos y corrige los suyos. No borra.
drop policy if exists "grupos admin" on public.grupos;
create policy "grupos admin" on public.grupos for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "ver grupos de mi area" on public.grupos;
create policy "ver grupos de mi area" on public.grupos for select to authenticated using (data ->> 'area' = (select privado.mi_area()));
drop policy if exists "registrar grupos de mi area" on public.grupos;
create policy "registrar grupos de mi area" on public.grupos for insert to authenticated with check (data ->> 'area' = (select privado.mi_area()) and creado_por = (select auth.uid()));
drop policy if exists "corregir mis grupos" on public.grupos;
create policy "corregir mis grupos" on public.grupos for update to authenticated using (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area())) with check (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area()));

-- Checklists: el supervisor crea y edita los de su área, y elimina solo los que él creó.
drop policy if exists "listas admin" on public.listas;
create policy "listas admin" on public.listas for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "ver listas de mi area" on public.listas;
create policy "ver listas de mi area" on public.listas for select to authenticated using (data ->> 'area' = (select privado.mi_area()));
drop policy if exists "crear listas de mi area" on public.listas;
create policy "crear listas de mi area" on public.listas for insert to authenticated with check (data ->> 'area' = (select privado.mi_area()) and creado_por = (select auth.uid()));
drop policy if exists "editar listas de mi area" on public.listas;
create policy "editar listas de mi area" on public.listas for update to authenticated using (data ->> 'area' = (select privado.mi_area())) with check (data ->> 'area' = (select privado.mi_area()));
drop policy if exists "eliminar mis listas" on public.listas;
create policy "eliminar mis listas" on public.listas for delete to authenticated using (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area()));

-- Revisiones: el supervisor ve las de su área, guarda nuevas y corrige las suyas. No borra.
drop policy if exists "revisiones admin" on public.revisiones;
create policy "revisiones admin" on public.revisiones for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "ver revisiones de mi area" on public.revisiones;
create policy "ver revisiones de mi area" on public.revisiones for select to authenticated using (data ->> 'area' = (select privado.mi_area()));
drop policy if exists "guardar revisiones de mi area" on public.revisiones;
create policy "guardar revisiones de mi area" on public.revisiones for insert to authenticated with check (data ->> 'area' = (select privado.mi_area()) and creado_por = (select auth.uid()));
drop policy if exists "corregir mis revisiones" on public.revisiones;
create policy "corregir mis revisiones" on public.revisiones for update to authenticated using (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area())) with check (creado_por = (select auth.uid()) and data ->> 'area' = (select privado.mi_area()));
