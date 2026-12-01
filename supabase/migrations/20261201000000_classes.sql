-- Classes: named groups of students. Teachers give homework to a class as well as (or instead
-- of) to students one by one, and an assignment given to a class belongs to whoever is in it now:
-- a student who joins later gets it, and one who leaves stops seeing it (the sessions they did for
-- it stay in their history).
--
-- Access rules, enforced by row-level security:
--   * every teacher can make, rename, archive and delete any class, and put any student in or
--     take them out of it;
--   * a student sees the classes they're in, but not who else is in them;
--   * only the teacher who made an assignment decides which classes it's given to, as with students.

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  -- Set when the class is put away, e.g. at the end of a term: it's hidden from the lists to pick
  -- from, but its students keep its homework and nothing is deleted.
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create index class_members_student on public.class_members (student_id);

create table public.assignment_classes (
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  primary key (assignment_id, class_id)
);

create index assignment_classes_class on public.assignment_classes (class_id);

-- Whether the signed-in account is in the class. Security definer, like is_assigned(), so the
-- policies below can use it without the tables' policies checking each other in a loop.
create function public.is_class_member(in_class uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.class_members
    where class_id = in_class and student_id = (select auth.uid())
  );
$$;

-- An assignment is given to a student directly, or through a class they're in. Everything that
-- asks whether a student has an assignment (reading it, saving a session for it) goes through here.
create or replace function public.is_assigned(assignment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.assignment_students
    where assignment_id = assignment and student_id = (select auth.uid())
  ) or exists (
    select 1
    from public.assignment_classes ac
    join public.class_members cm on cm.class_id = ac.class_id
    where ac.assignment_id = assignment and cm.student_id = (select auth.uid())
  );
$$;

-- Everyone each assignment is given to, directly or through a class. Security invoker, so the
-- policies still apply: a student sees only their own rows.
create view public.assignment_recipients
with (security_invoker = true)
as
select assignment_id, student_id from public.assignment_students
union
select ac.assignment_id, cm.student_id
from public.assignment_classes ac
join public.class_members cm on cm.class_id = ac.class_id;

alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.assignment_classes enable row level security;

create policy "Read classes you're in, or any as a teacher" on public.classes
  for select to authenticated
  using ((select public.is_teacher()) or public.is_class_member(id));
create policy "Teachers add classes" on public.classes
  for insert to authenticated
  with check ((select public.is_teacher()));
create policy "Teachers change classes" on public.classes
  for update to authenticated
  using ((select public.is_teacher()))
  with check ((select public.is_teacher()));
create policy "Teachers delete classes" on public.classes
  for delete to authenticated
  using ((select public.is_teacher()));

create policy "Read own place in a class, or any as a teacher" on public.class_members
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_teacher()));
create policy "Teachers put students in classes" on public.class_members
  for insert to authenticated
  with check (
    (select public.is_teacher())
    and exists (select 1 from public.profiles p where p.id = student_id and p.role = 'student')
  );
create policy "Teachers take students out of classes" on public.class_members
  for delete to authenticated
  using ((select public.is_teacher()));

create policy "Read which of your classes got an assignment, or any as a teacher" on public.assignment_classes
  for select to authenticated
  using ((select public.is_teacher()) or public.is_class_member(class_id));
create policy "Give own assignments to classes" on public.assignment_classes
  for insert to authenticated
  with check (
    (select public.is_teacher())
    and exists (select 1 from public.assignments a where a.id = assignment_id and a.teacher_id = (select auth.uid()))
  );
create policy "Take own assignments back from classes" on public.assignment_classes
  for delete to authenticated
  using (
    (select public.is_teacher())
    and exists (select 1 from public.assignments a where a.id = assignment_id and a.teacher_id = (select auth.uid()))
  );

revoke all on public.classes, public.class_members, public.assignment_classes from anon, authenticated;
grant select, insert, delete on public.classes, public.class_members, public.assignment_classes to authenticated;
grant update (name, description, archived_at) on public.classes to authenticated;

revoke all on public.assignment_recipients from anon, authenticated;
grant select on public.assignment_recipients to authenticated;

-- Used by the policies, so it must stay callable by signed-in accounts.
revoke execute on function public.is_class_member(uuid) from public, anon;
grant execute on function public.is_class_member(uuid) to authenticated;
