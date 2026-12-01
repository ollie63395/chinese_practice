import { check, myId, supabase } from '../lib/supabase';
import type { Database } from './database.types';
import { toPracticeLog } from './practices';
import { invalidate } from './store';
import type { PracticeComment, PracticeLog, PracticeReview } from './types';

type CommentRow = Database['public']['Tables']['practice_comments']['Row'];
type ReviewRow = Database['public']['Tables']['practice_reviews']['Row'];

function toComment(row: CommentRow): PracticeComment {
  return {
    id: row.id,
    practiceOwnerId: row.practice_owner_id,
    practiceId: row.practice_id,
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

/** After a change to the feedback on an account's sessions, reload whatever shows it. */
function feedbackChanged(ownerId: string): void {
  invalidate(`${ownerId}/comments`);
  invalidate(`${ownerId}/reviews`);
  invalidate('feedback');
}

/** Every comment on an account's sessions, oldest first: the signed-in one's own, or any for a teacher. */
export async function fetchComments(ownerId: string): Promise<PracticeComment[]> {
  const rows = check(
    await supabase.from('practice_comments').select('*').eq('practice_owner_id', ownerId).order('created_at'),
  );
  return rows.map(toComment);
}

export interface CommentDraft {
  /** Whose session it's on. */
  ownerId: string;
  practiceId: string;
  body: string;
  /** A line of the session's notes it's about. */
  quote: string | null;
}

/** On the signed-in account's own session, or (for a teacher) anyone's. */
export async function addComment({ ownerId, practiceId, body, quote }: CommentDraft): Promise<PracticeComment> {
  const row = check(
    await supabase
      .from('practice_comments')
      .insert({ practice_owner_id: ownerId, practice_id: practiceId, body, quote })
      .select('*')
      .single(),
  );
  feedbackChanged(ownerId);
  return toComment(row);
}

/** Only the comment's author can delete it. */
export async function deleteComment(comment: PracticeComment): Promise<void> {
  check(await supabase.from('practice_comments').delete().eq('id', comment.id).select('id').single());
  feedbackChanged(comment.practiceOwnerId);
}

/** Marks what others wrote on one of the signed-in account's sessions as read. */
export async function markCommentsSeen(practiceId: string): Promise<void> {
  const me = await myId();
  check(await supabase.rpc('mark_comments_seen', { practice: practiceId }));
  feedbackChanged(me);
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
  feedbackChanged(ownerId);
}

/** Teachers only: undoes `markReviewed`. */
export async function unmarkReviewed(ownerId: string, practiceId: string): Promise<void> {
  check(await supabase.from('practice_reviews').delete().eq('practice_owner_id', ownerId).eq('practice_id', practiceId));
  feedbackChanged(ownerId);
}

/** A practice session with whose it is, for lists across accounts. */
export interface OwnedPracticeLog extends PracticeLog {
  ownerId: string;
}

export interface FeedbackQueue {
  practices: OwnedPracticeLog[];
  comments: PracticeComment[];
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
    comments: check(comments).map(toComment),
    reviews: check(reviews).map(toReview),
  };
}
