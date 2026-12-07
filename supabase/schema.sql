-- Skema Supabase untuk Sekitar (SIG UMKM Pekanbaru)
-- Jalankan di Supabase Dashboard → SQL Editor → New query → Run.

create table if not exists public.umkm (
  id            text primary key,
  slug          text not null,
  nama          text not null,
  kategori      text not null check (kategori in ('kuliner', 'retail', 'jasa', 'sembako', 'galon')),
  jenis_asli    text,
  lat           double precision not null,
  lon           double precision not null,
  kelurahan     text,
  kecamatan     text,
  dalam_batas   boolean not null default true,
  jarak_batas_m double precision,
  omzet         bigint not null default 0,
  omzet_tier    text not null,
  omzet_label   text not null,
  pekerja       integer,
  lama_usaha    numeric,
  marketplace   boolean not null default false,
  digitalisasi  boolean not null default false,
  elevasi       numeric,
  dicatat_pada  date,
  titik_bersama integer not null default 1,
  created_at    timestamptz not null default now()
);

create index if not exists umkm_kategori_idx  on public.umkm (kategori);
create index if not exists umkm_kelurahan_idx on public.umkm (kelurahan);

-- Hak akses eksplisit (tabel yang dibuat lewat SQL Editor kadang tidak mewarisi
-- default privileges). Tanpa ini PostgREST menolak dengan 42501 permission denied.
grant usage on schema public to anon, authenticated, service_role;
grant select on public.umkm to anon, authenticated;
grant select, insert, update, delete on public.umkm to service_role;

-- Aplikasi hanya membaca data; penulisan dilakukan lewat service role (seed).
alter table public.umkm enable row level security;

drop policy if exists "umkm dapat dibaca publik" on public.umkm;
create policy "umkm dapat dibaca publik"
  on public.umkm
  for select
  to anon, authenticated
  using (true);
