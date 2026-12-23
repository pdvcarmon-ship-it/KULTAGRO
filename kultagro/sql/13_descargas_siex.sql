-- Histórico de descargas del Excel SIEX. Ejecutar en el SQL Editor de Supabase (se puede repetir).
create table if not exists public.descargas_siex (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,                 -- quién descargó
  creado_en        timestamptz not null default now(),
  modo             text not null check (modo in ('intervalo', 'campana')),
  fecha_desde      date not null,
  fecha_hasta      date not null,
  campana_nombre   text,
  finca_ids        text[] not null default '{}',
  num_tratamientos integer not null default 0
);

create index if not exists descargas_siex_creado_idx on public.descargas_siex (creado_en desc);

alter table public.descargas_siex enable row level security;

-- Cada usuario ve sus descargas y las de las fincas a las que ya tiene acceso (así empresa y
-- trabajadores comparten histórico, según las reglas que tenga la tabla `fincas`).
drop policy if exists descargas_siex_select on public.descargas_siex;
create policy descargas_siex_select on public.descargas_siex for select using (
  user_id = auth.uid()
  or exists (select 1 from public.fincas f where f.id::text = any (descargas_siex.finca_ids))
);

drop policy if exists descargas_siex_insert on public.descargas_siex;
create policy descargas_siex_insert on public.descargas_siex for insert with check (user_id = auth.uid());
