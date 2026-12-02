import { check, myId, supabase } from '../lib/supabase';
import type { Database } from './database.types';
import { toPracticeLog } from './practices';
import { invalidate } from './store';
import type { CommentSubject, FeedbackComment, PracticeLog, PracticeReview } from './types';

type PracticeCommentRow = Database['public']['Tables']['practice_comments']['Row'];
type WordCommentRow = Database['public']['Tables']['word_comments']['Row'];
type ReviewRow = Database['public']['Tables']['practice_reviews']['Row'];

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

function toReview(row: ReviewRow): PracticeReview {
  return {
    practiceOwnerId: row.practice_owner_id,
    practiceId: row.practice_id,
    reviewedBy: row.reviewed_by,
    reviewedAt: Date.parse(row.reviewed_at),
  };
}

/** After a change to the comments on an account's sessions or words, reload whatever shows them. */
function commentsChanged(subject: CommentSubject, ownerId: string): void {
  invalidate(`${ownerId}/${CACHE[subject]}`);
  if (subject === 'practice') invalidate(`${ownerId}/reviews`);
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

/** Teachers only: which of an account's sessions a teacher has marked as looked at. */
export async function fetchReviews(ownerId: string): Promise<PracticeReview[]> {
  const rows = check(await supabase.from('practice_reviews').select('*').eq('practice_owner_id', ownerId));
  return rows.map(toReview);
}

/** Teachers only: a session needs no feedback for now, without commenting on it. */
export async function markReviewed(ownerId: string, practiceId: string): Promise<void> {
  const me = await myId();
  check(
    await supabase.from('practice_reviews').upsert(
      { practice_owner_id: ownerId, practice_id: practiceId, reviewed_by: me, reviewed_at: new Date().toISOString() },
      { onConflict: 'practice_owner_id,practice_id' },
    ),
  );
  commentsChanged('practice', ownerId);
}

/** Teachers only: undoes `markReviewed`. */
export async function unmarkReviewed(ownerId: string, practiceId: string): Promise<void> {
  check(await supabase.from('practice_reviews').delete().eq('practice_owner_id', ownerId).eq('practice_id', practiceId));
  commentsChanged('practice', ownerId);
}

/** A practice session with whose it is, for lists across accounts. */
export interface OwnedPracticeLog extends PracticeLog {
  ownerId: string;
}

export interface FeedbackQueue {
  practices: OwnedPracticeLog[];
  comments: FeedbackComment[];
  reviews: PracticeReview[];
}

/**
 * Teachers only: every session started since `since`, with the comments and reviews on them, to
 * find those waiting for feedback. Anything written about a session comes after it started, so
 * comments and reviews since then are all of theirs. Newest sessions first.
 */
export async function fetchFeedbackQueue(since: number): Promise<FeedbackQueue> {
  const from = new Date(since).toISOString();
  const [practices, comments, reviews] = await Promise.all([
    supabase.from('practices').select('*').gte('started_at', from).order('started_at', { ascending: false }),
    supabase.from('practice_comments').select('*').gte('created_at', from).order('created_at'),
    supabase.from('practice_reviews').select('*').gte('reviewed_at', from),
  ]);
  return {
    practices: check(practices).map((row) => ({ ...toPracticeLog(row), ownerId: row.owner_id })),
    comments: check(comments).map((row) => toComment('practice', row)),
    reviews: check(reviews).map(toReview),
  };
}
