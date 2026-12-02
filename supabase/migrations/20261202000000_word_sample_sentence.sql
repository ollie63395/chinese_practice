-- An optional sample sentence on each word: a Chinese sentence showing how the word is used,
-- to help a learner remember it in context. Empty when not filled in.

alter table public.words
  add column sample_sentence text not null default ''
    check (char_length(sample_sentence) <= 1000);
