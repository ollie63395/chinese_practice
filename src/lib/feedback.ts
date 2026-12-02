import type { FeedbackComment, PracticeReview } from '../db/types';

/** The lines of a session's notes that can be quoted: trimmed, without the empty ones. */
export function noteLines(notes: string): string[] {
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Identifies a thread across accounts and kinds (ids are only unique per account per kind). */
export function subjectKey(subject: string, ownerId: string, subjectId: string): string {
  return `${subject}/${ownerId}/${subjectId}`;
}

/** Comments grouped by what they're on (see `subjectKey`), oldest first within each. */
export function groupComments(comments: readonly FeedbackComment[]): Map<string, FeedbackComment[]> {
  const groups = new Map<string, FeedbackComment[]>();
  for (const comment of [...comments].sort((a, b) => a.createdAt - b.createdAt)) {
    const key = subjectKey(comment.subject, comment.ownerId, comment.subjectId);
    const group = groups.get(key);
    if (group) group.push(comment);
    else groups.set(key, [comment]);
  }
  return groups;
}

/** Comments someone else wrote on `me`'s sessions or words that `me` hasn't read yet. */
export function unreadFor(comments: readonly FeedbackComment[], me: string): FeedbackComment[] {
  return comments.filter((c) => c.ownerId === me && c.authorId !== me && c.seenAt === null);
}

export interface FeedbackCount {
  count: number;
  /** How many of them the owner hasn't read (always 0 when someone else is looking). */
  unread: number;
}

/**
 * For each session or word (by its id: these are one account's, one kind), how many comments it
 * has, and how many are unread.
 */
export function feedbackCounts(comments: readonly FeedbackComment[], me: string): Map<string, FeedbackCount> {
  const counts = new Map<string, FeedbackCount>();
  const unread = new Set(unreadFor(comments, me).map((c) => c.id));
  for (const comment of comments) {
    const entry = counts.get(comment.subjectId) ?? { count: 0, unread: 0 };
    entry.count++;
    if (unread.has(comment.id)) entry.unread++;
    counts.set(comment.subjectId, entry);
  }
  return counts;
}

/** How many comments quote each line of the notes. */
export function quoteCounts(comments: readonly FeedbackComment[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { quote } of comments) if (quote) counts.set(quote, (counts.get(quote) ?? 0) + 1);
  return counts;
}

/**
 * Whether a session waits for a teacher: it has something to respond to (notes, or something the
 * student wrote under it), and no teacher has responded (commented, or marked it looked at) since
 * the student last wrote. `comments` are the session's own.
 */
export function needsFeedback(
  practice: { ownerId: string; notes: string },
  comments: readonly FeedbackComment[],
  review: Pick<PracticeReview, 'reviewedAt'> | undefined,
): boolean {
  const fromStudent = comments.filter((c) => c.authorId === practice.ownerId && !c.byTeacher);
  if (!practice.notes.trim() && fromStudent.length === 0) return false;
  const lastTeacher = Math.max(
    review?.reviewedAt ?? -Infinity,
    ...comments.filter((c) => c.byTeacher).map((c) => c.createdAt),
  );
  if (lastTeacher === -Infinity) return true;
  return fromStudent.some((c) => c.createdAt > lastTeacher);
}

/** A session waiting for a teacher's feedback, with the comments under it. */
export interface WaitingSession<P> {
  practice: P;
  comments: FeedbackComment[];
  /** When the student last did something there: finished the session, or wrote under it. */
  lastActivity: number;
}

/**
 * The sessions waiting for a teacher's feedback (see `needsFeedback`), the latest activity first.
 * Teachers' own sessions are left out.
 */
export function waitingForFeedback<P extends { ownerId: string; id: string; notes: string; endedAt: number }>(
  practices: readonly P[],
  comments: readonly FeedbackComment[],
  reviews: readonly PracticeReview[],
  teacherIds: ReadonlySet<string>,
): WaitingSession<P>[] {
  const byPractice = groupComments(comments);
  const reviewed = new Map(reviews.map((r) => [subjectKey('practice', r.practiceOwnerId, r.practiceId), r]));
  const waiting: WaitingSession<P>[] = [];
  for (const practice of practices) {
    if (teacherIds.has(practice.ownerId)) continue;
    const key = subjectKey('practice', practice.ownerId, practice.id);
    const own = byPractice.get(key) ?? [];
    if (!needsFeedback(practice, own, reviewed.get(key))) continue;
    const fromStudent = own.filter((c) => c.authorId === practice.ownerId && !c.byTeacher).map((c) => c.createdAt);
    waiting.push({ practice, comments: own, lastActivity: Math.max(practice.endedAt, ...fromStudent) });
  }
  return waiting.sort((a, b) => b.lastActivity - a.lastActivity);
}
