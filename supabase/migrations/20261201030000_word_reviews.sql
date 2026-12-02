-- "Looked at" marks for words, mirroring practice_reviews: a teacher can clear a student's reply
-- on a word from the teacher's list of new replies without having to write something back.
--
-- Access rules match practice_reviews: only teachers read or change them, as themselves.

create table public.word_reviews (
  word_owner_id uuid not null,
  word_id text not null,
  reviewed_by uuid default auth.uid() references public.profiles (id) on delete set null,
  reviewed_at timestamptz not null default now(),
  primary key (word_owner_id, word_id),
  foreign key (word_owner_id, word_id) references public.words (owner_id, id)
    on update cascade on delete cascade
);

create index word_reviews_reviewed_at on public.word_reviews (reviewed_at);

alter table public.word_reviews enable row level security;

create policy "Teachers read word reviews" on public.word_reviews
  for select to authenticated
  using ((select public.is_teacher()));
create policy "Teachers mark words looked at" on public.word_reviews
  for insert to authenticated
  with check ((select public.is_teacher()) and reviewed_by = (select auth.uid()));
create policy "Teachers mark words looked at again" on public.word_reviews
  for update to authenticated
  using ((select public.is_teacher()))
  with check ((select public.is_teacher()) and reviewed_by = (select auth.uid()));
create policy "Teachers unmark words" on public.word_reviews
  for delete to authenticated
  using ((select public.is_teacher()));

revoke all on public.word_reviews from anon, authenticated;
grant select, insert, delete on public.word_reviews to authenticated;
-- Upserting writes every column it's given, the key included.
grant update (word_owner_id, word_id, reviewed_by, reviewed_at) on public.word_reviews to authenticated;
