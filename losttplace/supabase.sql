-- ==========================================
-- LOSTTPLACE DATABASE
-- ==========================================

create table if not exists public.pixels (

    cell_key text primary key,

    x integer not null,

    y integer not null,

    color text not null
        check (color ~ '^#[0-9A-Fa-f]{6}$'),

    updated_at timestamptz not null default now()

);


-- ==========================================
-- INDEXES
-- ==========================================

create index if not exists pixels_coordinates_idx
on public.pixels (x, y);


-- ==========================================
-- ROW LEVEL SECURITY
-- ==========================================

alter table public.pixels
enable row level security;


-- READ PIXELS

drop policy if exists "Public can read pixels"
on public.pixels;

create policy "Public can read pixels"
on public.pixels

for select

to anon, authenticated

using (true);


-- CREATE PIXELS

drop policy if exists "Public can create pixels"
on public.pixels;

create policy "Public can create pixels"
on public.pixels

for insert

to anon, authenticated

with check (
    color ~ '^#[0-9A-Fa-f]{6}$'
);


-- UPDATE PIXELS

drop policy if exists "Public can update pixels"
on public.pixels;

create policy "Public can update pixels"
on public.pixels

for update

to anon, authenticated

using (true)

with check (
    color ~ '^#[0-9A-Fa-f]{6}$'
);


-- DELETE PIXELS

drop policy if exists "Public can delete pixels"
on public.pixels;

create policy "Public can delete pixels"
on public.pixels

for delete

to anon, authenticated

using (true);


-- ==========================================
-- TABLE PERMISSIONS
-- ==========================================

grant select, insert, update, delete
on public.pixels
to anon, authenticated;


-- ==========================================
-- REALTIME
-- ==========================================

do $$
begin

    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'pixels'
    ) then

        alter publication supabase_realtime
        add table public.pixels;

    end if;

end $$;
