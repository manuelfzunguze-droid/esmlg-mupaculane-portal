-- ESMLG: public contact requests for enrolment information.
-- Execute once in Supabase SQL Editor. Does not create confirmed enrolments.

create table if not exists public.enrollment_requests (
  id uuid primary key default gen_random_uuid(),
  student_name text not null check (char_length(trim(student_name)) between 2 and 120),
  intended_class text not null check (intended_class in ('7.ª','8.ª','9.ª','10.ª','11.ª','12.ª')),
  guardian_name text not null check (char_length(trim(guardian_name)) between 2 and 120),
  guardian_phone text not null check (char_length(trim(guardian_phone)) between 6 and 30),
  previous_school text,
  status text not null default 'pending' check (status in ('pending','contacted','approved','rejected')),
  created_at timestamptz not null default now()
);

alter table public.enrollment_requests enable row level security;

grant insert on table public.enrollment_requests to anon;
grant select, update on table public.enrollment_requests to authenticated;

drop policy if exists "Public can submit enrolment requests" on public.enrollment_requests;
create policy "Public can submit enrolment requests"
on public.enrollment_requests
for insert
to anon
with check (status = 'pending');

drop policy if exists "Admins manage enrolment requests" on public.enrollment_requests;
create policy "Admins manage enrolment requests"
on public.enrollment_requests
for all
to authenticated
using (public.is_school_admin())
with check (public.is_school_admin());

-- The admin panel also reads and writes academic_years.
grant select, insert, update, delete on public.academic_years to authenticated;

drop policy if exists "Admins manage academic years" on public.academic_years;
create policy "Admins manage academic years"
on public.academic_years
for all
to authenticated
using (public.is_school_admin())
with check (public.is_school_admin());
