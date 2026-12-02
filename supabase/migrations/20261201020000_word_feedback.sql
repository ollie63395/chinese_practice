-- Feedback on words: the same thread of comments as on practice sessions, but under a word in a
-- student's bank, so a teacher can comment anywhere a student learns. A teacher comments on a
-- word (e.g. a wrong tone), and the student replies.
--
-- Access rules match practice_comments: a student reads and writes comments only on their own
-- words, teachers on anyone's; the author's name and role are filled in by the database; comments
-- can't be edited, and only their author deletes them.

create table public.word_comments (
  id uuid primary key default gen_random_uuid(),
  word_owner_id uuid not null,
  word_id text not null,
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null default '',
  by_teacher boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  -- Unused for now (words have no lines to quote), but kept so the thread works the same as on sessions.
  quote text check (char_length(quote) between 1 and 1000),
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (word_owner_id, word_id) references public.words (owner_id, id)
    on update cascade on delete cascade
);

create index word_comments_word on public.word_comments (word_owner_id, word_id, created_at);
create index word_comments_created_at on public.word_comments (created_at);

-- The same trigger as practice_comments: whoever is signed in is the author, under their own name.
create trigger fill_comment_author
  before insert on public.word_comments
  for each row execute function public.fill_comment_author();

alter table public.word_comments enable row level security;

create policy "Read comments on own words, or any as a teacher" on public.word_comments
  for select to authenticated
  using (word_owner_id = (select auth.uid()) or (select public.is_teacher()));
create policy "Comment on own words, or any as a teacher" on public.word_comments
  for insert to authenticated
  with check (word_owner_id = (select auth.uid()) or (select public.is_teacher()));
create policy "Delete own word comments" on public.word_comments
  for delete to authenticated
  using (author_id = (select auth.uid()));

revoke all on public.word_comments from anon, authenticated;
grant select, delete on public.word_comments to authenticated;
grant insert (word_owner_id, word_id, body, quote) on public.word_comments to authenticated;

-- Marks the comments others wrote on one of the signed-in account's words as read.
create function public.mark_word_comments_seen(in_word text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.word_comments
  set seen_at = now()
  where word_owner_id = (select auth.uid())
    and word_id = in_word
    and author_id is distinct from (select auth.uid())
    and seen_at is null;
$$;

revoke execute on function public.mark_word_comments_seen(text) from public, anon;
grant execute on function public.mark_word_comments_seen(text) to authenticated;
