-- Secure student sign-in and class grade visibility.
alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

create or replace function public.student_is_active_in_class(target_class_id uuid, target_year_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.students s
    join public.profiles p on p.id = s.profile_id and p.role = 'student'
    join public.enrollments e on e.student_id = s.id
    where s.profile_id = (select auth.uid())
      and e.class_id = target_class_id
      and e.academic_year_id = target_year_id
      and e.status = 'active'
  );
$$;

create or replace function public.student_can_view_student(target_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.students viewer
    join public.profiles p on p.id = viewer.profile_id and p.role = 'student'
    join public.enrollments own_enrollment
      on own_enrollment.student_id = viewer.id and own_enrollment.status = 'active'
    join public.enrollments other_enrollment
      on other_enrollment.class_id = own_enrollment.class_id
      and other_enrollment.academic_year_id = own_enrollment.academic_year_id
      and other_enrollment.status = 'active'
    where viewer.profile_id = (select auth.uid())
      and other_enrollment.student_id = target_student_id
  );
$$;

revoke all on function public.student_is_active_in_class(uuid, uuid) from public, anon;
revoke all on function public.student_can_view_student(uuid) from public, anon;
grant execute on function public.student_is_active_in_class(uuid, uuid) to authenticated;
grant execute on function public.student_can_view_student(uuid) to authenticated;

grant select on public.students, public.enrollments, public.classes,
  public.academic_years, public.subjects, public.grades to authenticated;

drop policy if exists "Students view own and class students" on public.students;
create policy "Students view own and class students"
on public.students for select to authenticated
using (profile_id = (select auth.uid()) or public.student_can_view_student(id));

drop policy if exists "Students view own class enrollments" on public.enrollments;
create policy "Students view own class enrollments"
on public.enrollments for select to authenticated
using (
  public.student_is_active_in_class(class_id, academic_year_id)
);

drop policy if exists "Students view enrolled classes" on public.classes;
create policy "Students view enrolled classes"
on public.classes for select to authenticated
using (public.student_is_active_in_class(id, academic_year_id));

drop policy if exists "Students view enrolled academic years" on public.academic_years;
create policy "Students view enrolled academic years"
on public.academic_years for select to authenticated
using (
  exists (
    select 1 from public.classes c
    where c.academic_year_id = academic_years.id
      and public.student_is_active_in_class(c.id, c.academic_year_id)
  )
);

drop policy if exists "Students view subject catalogue" on public.subjects;
create policy "Students view subject catalogue"
on public.subjects for select to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = (select auth.uid()) and p.role = 'student'
));

drop policy if exists "Students view approved class grades" on public.grades;
create policy "Students view approved class grades"
on public.grades for select to authenticated
using (
  validation_status = 'approved'
  and exists (
    select 1 from public.enrollments e
    where e.id = grades.enrollment_id
      and public.student_is_active_in_class(e.class_id, e.academic_year_id)
  )
);
