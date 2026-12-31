-- Public notices, news and school calendar entries managed from the admin panel.

create table if not exists public.school_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 2 and 160),
  body text not null check (char_length(trim(body)) between 2 and 5000),
  kind text not null default 'aviso' check (kind in ('aviso', 'noticia', 'evento')),
  event_date date,
  is_published boolean not null default false,
  published_at timestamptz not null default now(),
  expires_at date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.school_announcements enable row level security;

grant select on public.school_announcements to anon, authenticated;
grant insert, update, delete on public.school_announcements to authenticated;

drop policy if exists "Public read published school announcements" on public.school_announcements;
create policy "Public read published school announcements"
on public.school_announcements
for select
to anon, authenticated
using (
  is_published
  and published_at <= now()
  and (expires_at is null or expires_at >= current_date)
);

drop policy if exists "Admins manage school announcements" on public.school_announcements;
create policy "Admins manage school announcements"
on public.school_announcements
for all
to authenticated
using (public.is_school_admin())
with check (public.is_school_admin());
