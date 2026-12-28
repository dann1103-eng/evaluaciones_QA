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

-- Fecha de cambio, y el nombre del supervisor siempre es el de su perfil.
create or replace function privado.al_guardar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_table_name = 'evals' and privado.mi_area() is not null then
    new.data := jsonb_set(new.data, '{evaluador}', to_jsonb((select nombre from public.perfiles where id = auth.uid())));
  end if;
  return new;
end $$;
revoke all on function privado.al_guardar() from public, anon;

create or replace trigger al_guardar before insert or update on public.people for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.evals for each row execute function privado.al_guardar();
create or replace trigger al_guardar before insert or update on public.questions for each row execute function privado.al_guardar();

-- Sin sesión no hay acceso a nada.
revoke all on public.perfiles, public.people, public.evals, public.questions from public, anon, authenticated;
grant select on public.perfiles, public.people, public.evals, public.questions to authenticated;
-- La función «usuarios» crea y edita perfiles con la clave secreta.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.perfiles to service_role;
grant insert (id, data), update (data), delete on public.people, public.evals, public.questions to authenticated;

alter table public.perfiles enable row level security;
alter table public.people enable row level security;
alter table public.evals enable row level security;
alter table public.questions enable row level security;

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
drop policy if exists "preguntas admin" on public.questions;
create policy "preguntas admin" on public.questions for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
drop policy if exists "preguntas de mi area" on public.questions;
create policy "preguntas de mi area" on public.questions for select to authenticated using ((select privado.mi_area()) is not null and (data ->> 'area' = 'Todas' or (select privado.mi_area()) in (data ->> 'area', data ->> 'area2')));
