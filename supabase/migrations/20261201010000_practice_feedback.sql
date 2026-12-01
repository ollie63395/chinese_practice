-- Feedback on practice sessions: a thread of comments under each saved session. A teacher
-- comments on what a student wrote in their notes (a comment can quote one line of them), and the
-- student can reply. Teachers can also mark a session as looked at without commenting, so it
-- leaves their list of sessions waiting for feedback.
--
-- Access rules, enforced by row-level security:
--   * a student reads and writes comments only on their own sessions; teachers on anyone's;
--   * who wrote a comment (name, and whether a teacher) is filled in by the database, not the app;
--   * comments can be deleted by whoever wrote them, and can't be edited;
--   * only the session's owner marks comments as read, through mark_comments_seen();
--   * only teachers see or change which sessions have been looked at.

create table public.practice_comments (
  id uuid primary key default gen_random_uuid(),
  practice_owner_id uuid not null,
  practice_id text not null,
  author_id uuid references public.profiles (id) on delete set null,
  -- Copied from the author's profile when the comment is written: students can't read teachers'
  -- profiles, but need to see who commented.
  author_name text not null default '',
  by_teacher boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  -- The line of the session's notes the comment is about, if any.
  quote text check (char_length(quote) between 1 and 1000),
  -- When the session's owner read it; only set for comments by someone else.
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (practice_owner_id, practice_id) references public.practices (owner_id, id)
    on update cascade on delete cascade
);

create index practice_comments_practice on public.practice_comments (practice_owner_id, practice_id, created_at);
create index practice_comments_created_at on public.practice_comments (created_at);

-- Whoever is signed in is the author, whatever the app sent.
create function public.fill_comment_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author public.profiles;
begin
  select * into author from public.profiles where id = (select auth.uid());
  new.author_id := author.id;
  new.author_name := coalesce(author.display_name, '');
  new.by_teacher := coalesce(author.role = 'teacher', false);
  new.seen_at := null;
  new.created_at := now();
  return new;
end;
$$;

create trigger fill_comment_author
  before insert on public.practice_comments
  for each row execute function public.fill_comment_author();

alter table public.practice_comments enable row level security;

create policy "Read comments on own sessions, or any as a teacher" on public.practice_comments
  for select to authenticated
  using (practice_owner_id = (select auth.uid()) or (select public.is_teacher()));
create policy "Comment on own sessions, or any as a teacher" on public.practice_comments
  for insert to authenticated
  with check (practice_owner_id = (select auth.uid()) or (select public.is_teacher()));
create policy "Delete own comments" on public.practice_comments
  for delete to authenticated
  using (author_id = (select auth.uid()));

revoke all on public.practice_comments from anon, authenticated;
grant select, delete on public.practice_comments to authenticated;
grant insert (practice_owner_id, practice_id, body, quote) on public.practice_comments to authenticated;

-- Marks the comments others wrote on one of the signed-in account's sessions as read. A function,
-- because letting owners update comments directly would let them change what the teacher wrote.
create function public.mark_comments_seen(practice text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.practice_comments
  set seen_at = now()
  where practice_owner_id = (select auth.uid())
    and practice_id = practice
    and author_id is distinct from (select auth.uid())
    and seen_at is null;
$$;

-- ---------------------------------------------------------------- Looked at by a teacher

create table public.practice_reviews (
  practice_owner_id uuid not null,
  practice_id text not null,
  reviewed_by uuid default auth.uid() references public.profiles (id) on delete set null,
  reviewed_at timestamptz not null default now(),
  primary key (practice_owner_id, practice_id),
  foreign key (practice_owner_id, practice_id) references public.practices (owner_id, id)
    on update cascade on delete cascade
);

create index practice_reviews_reviewed_at on public.practice_reviews (reviewed_at);

alter table public.practice_reviews enable row level security;

create policy "Teachers read reviews" on public.practice_reviews
  for select to authenticated
  using ((select public.is_teacher()));
create policy "Teachers mark sessions looked at" on public.practice_reviews
  for insert to authenticated
  with check ((select public.is_teacher()) and reviewed_by = (select auth.uid()));
create policy "Teachers mark sessions looked at again" on public.practice_reviews
  for update to authenticated
  using ((select public.is_teacher()))
  with check ((select public.is_teacher()) and reviewed_by = (select auth.uid()));
create policy "Teachers unmark sessions" on public.practice_reviews
  for delete to authenticated
  using ((select public.is_teacher()));

revoke all on public.practice_reviews from anon, authenticated;
grant select, insert, delete on public.practice_reviews to authenticated;
-- Upserting writes every column it's given, the key included.
grant update (practice_owner_id, practice_id, reviewed_by, reviewed_at) on public.practice_reviews to authenticated;

revoke execute on function public.mark_comments_seen(text) from public, anon;
grant execute on function public.mark_comments_seen(text) to authenticated;
revoke execute on function public.fill_comment_author() from public, anon, authenticated;
