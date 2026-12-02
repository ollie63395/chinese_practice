import { check, myId, supabase } from '../lib/supabase';
import type { Database } from './database.types';
import { toPracticeLog } from './practices';
import { invalidate } from './store';
import type { CommentSubject, FeedbackComment, FeedbackReview, PracticeLog } from './types';

type PracticeCommentRow = Database['public']['Tables']['practice_comments']['Row'];
type WordCommentRow = Database['public']['Tables']['word_comments']['Row'];
type PracticeReviewRow = Database['public']['Tables']['practice_reviews']['Row'];
type WordReviewRow = Database['public']['Tables']['word_reviews']['Row'];

/** Where a comment thread lives: a practice session or a word, and whose. */
export interface CommentTarget {
  subject: CommentSubject;
  ownerId: string;
  id: string;
}

// The cache key each kind's comments live under, per account.
const CACHE: Record<CommentSubject, string> = { practice: 'comments', word: 'word-comments' };

function toComment(subject: CommentSubject, row: PracticeCommentRow | WordCommentRow): FeedbackComment {
  const ownerId = 'practice_owner_id' in row ? row.practice_owner_id : row.word_owner_id;
  const subjectId = 'practice_id' in row ? row.practice_id : row.word_id;
  return {
    id: row.id,
    subject,
    ownerId,
    subjectId,
    authorId: row.author_id,
    authorName: row.author_name,
    byTeacher: row.by_teacher,
    body: row.body,
    quote: row.quote,
    seenAt: row.seen_at ? Date.parse(row.seen_at) : null,
    createdAt: Date.parse(row.created_at),
  };
}

function toReview(subject: CommentSubject, row: PracticeReviewRow | WordReviewRow): FeedbackReview {
  const ownerId = 'practice_owner_id' in row ? row.practice_owner_id : row.word_owner_id;
  const subjectId = 'practice_id' in row ? row.practice_id : row.word_id;
  return { subject, ownerId, subjectId, reviewedBy: row.reviewed_by, reviewedAt: Date.parse(row.reviewed_at) };
}

// The cache key each kind's reviews live under, per account.
const REVIEW_CACHE: Record<CommentSubject, string> = { practice: 'reviews', word: 'word-reviews' };

/** After a change to the comments on an account's sessions or words, reload whatever shows them. */
function commentsChanged(subject: CommentSubject, ownerId: string): void {
  invalidate(`${ownerId}/${CACHE[subject]}`);
  invalidate('feedback');
}

/** After a teacher marks a session or word looked at, reload whatever shows that. */
function reviewsChanged(subject: CommentSubject, ownerId: string): void {
  invalidate(`${ownerId}/${REVIEW_CACHE[subject]}`);
  invalidate('feedback');
}

/**
 * Every comment on an account's sessions or words, oldest first: the signed-in one's own, or any
 * for a teacher.
 */
export async function fetchComments(subject: CommentSubject, ownerId: string): Promise<FeedbackComment[]> {
  const rows =
    subject === 'practice'
      ? check(await supabase.from('practice_comments').select('*').eq('practice_owner_id', ownerId).order('created_at'))
      : check(await supabase.from('word_comments').select('*').eq('word_owner_id', ownerId).order('created_at'));
  return rows.map((row) => toComment(subject, row));
}

/** On the signed-in account's own session or word, or (for a teacher) anyone's. */
export async function addComment(target: CommentTarget, body: string, quote: string | null): Promise<FeedbackComment> {
  const row =
    target.subject === 'practice'
      ? check(
          await supabase
            .from('practice_comments')
            .insert({ practice_owner_id: target.ownerId, practice_id: target.id, body, quote })
            .select('*')
            .single(),
        )
      : check(
          await supabase
            .from('word_comments')
            .insert({ word_owner_id: target.ownerId, word_id: target.id, body, quote })
            .select('*')
            .single(),
        );
  commentsChanged(target.subject, target.ownerId);
  return toComment(target.subject, row);
}

/** Only the comment's author can delete it. */
export async function deleteComment(comment: FeedbackComment): Promise<void> {
  if (comment.subject === 'practice') {
    check(await supabase.from('practice_comments').delete().eq('id', comment.id).select('id').single());
  } else {
    check(await supabase.from('word_comments').delete().eq('id', comment.id).select('id').single());
  }
  commentsChanged(comment.subject, comment.ownerId);
}

/** Marks what others wrote on one of the signed-in account's sessions or words as read. */
export async function markCommentsSeen(subject: CommentSubject, subjectId: string): Promise<void> {
  const me = await myId();
  if (subject === 'practice') check(await supabase.rpc('mark_comments_seen', { practice: subjectId }));
  else check(await supabase.rpc('mark_word_comments_seen', { in_word: subjectId }));
  commentsChanged(subject, me);
}

/** Teachers only: which of an account's sessions or words a teacher has marked as looked at. */
export async function fetchReviews(subject: CommentSubject, ownerId: string): Promise<FeedbackReview[]> {
  const rows =
    subject === 'practice'
      ? check(await supabase.from('practice_reviews').select('*').eq('practice_owner_id', ownerId))
      : check(await supabase.from('word_reviews').select('*').eq('word_owner_id', ownerId));
  return rows.map((row) => toReview(subject, row));
}

/** Teachers only: a session or word needs no feedback for now, without commenting on it. */
export async function markReviewed(subject: CommentSubject, ownerId: string, id: string): Promise<void> {
  const me = await myId();
  const at = new Date().toISOString();
  if (subject === 'practice') {
    check(
      await supabase
        .from('practice_reviews')
        .upsert({ practice_owner_id: ownerId, practice_id: id, reviewed_by: me, reviewed_at: at }, { onConflict: 'practice_owner_id,practice_id' }),
    );
  } else {
    check(
      await supabase
        .from('word_reviews')
        .upsert({ word_owner_id: ownerId, word_id: id, reviewed_by: me, reviewed_at: at }, { onConflict: 'word_owner_id,word_id' }),
    );
  }
  reviewsChanged(subject, ownerId);
}

/** Teachers only: undoes `markReviewed`. */
export async function unmarkReviewed(subject: CommentSubject, ownerId: string, id: string): Promise<void> {
  if (subject === 'practice') {
    check(await supabase.from('practice_reviews').delete().eq('practice_owner_id', ownerId).eq('practice_id', id));
  } else {
    check(await supabase.from('word_reviews').delete().eq('word_owner_id', ownerId).eq('word_id', id));
  }
  reviewsChanged(subject, ownerId);
}

/** A practice session with whose it is, for lists across accounts. */
export interface OwnedPracticeLog extends PracticeLog {
  ownerId: string;
}

/** A word's characters, for showing which word a comment is on across accounts. */
export interface OwnedWord {
  ownerId: string;
  id: string;
  word: string;
}

export interface FeedbackQueue {
  practices: OwnedPracticeLog[];
  /** The words that have comments in the window, for display. */
  words: OwnedWord[];
  comments: FeedbackComment[];
  reviews: FeedbackReview[];
}

/**
 * Teachers only: everything in the last `since` window needed to work out which sessions wait for
 * feedback and which words or sessions have an unanswered reply — the sessions, the comments on
 * sessions and words, the "looked at" marks, and the words those comments are on. Anything written
 * about a session or word comes after it, so comments and marks since `since` are all of theirs.
 */
export async function fetchFeedbackQueue(since: number): Promise<FeedbackQueue> {
  const from = new Date(since).toISOString();
  const [practices, practiceComments, wordComments, practiceReviews, wordReviews] = await Promise.all([
    supabase.from('practices').select('*').gte('started_at', from).order('started_at', { ascending: false }),
    supabase.from('practice_comments').select('*').gte('created_at', from).order('created_at'),
    supabase.from('word_comments').select('*').gte('created_at', from).order('created_at'),
    supabase.from('practice_reviews').select('*').gte('reviewed_at', from),
    supabase.from('word_reviews').select('*').gte('reviewed_at', from),
  ]);
  const comments = [...check(practiceComments).map((r) => toComment('practice', r)), ...check(wordComments).map((r) => toComment('word', r))];
  const reviews = [...check(practiceReviews).map((r) => toReview('practice', r)), ...check(wordReviews).map((r) => toReview('word', r))];
  return {
    practices: check(practices).map((row) => ({ ...toPracticeLog(row), ownerId: row.owner_id })),
    words: await fetchCommentedWords(check(wordComments).map((r) => ({ ownerId: r.word_owner_id, id: r.word_id }))),
    comments,
    reviews,
  };
}

/**
 * The characters of the words a set of comments is on (teachers may read any word). Narrowed to
 * the owners and ids in play, then to the exact pairs, since ids repeat across accounts.
 */
async function fetchCommentedWords(on: { ownerId: string; id: string }[]): Promise<OwnedWord[]> {
  if (on.length === 0) return [];
  const owners = [...new Set(on.map((o) => o.ownerId))];
  const ids = [...new Set(on.map((o) => o.id))];
  const wanted = new Set(on.map((o) => `${o.ownerId}/${o.id}`));
  const rows = check(await supabase.from('words').select('owner_id, id, word').in('owner_id', owners).in('id', ids));
  return rows
    .filter((r) => wanted.has(`${r.owner_id}/${r.id}`))
    .map((r) => ({ ownerId: r.owner_id, id: r.id, word: r.word }));
}
