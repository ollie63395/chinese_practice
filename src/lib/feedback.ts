import type { PracticeComment, PracticeReview } from '../db/types';

/** The lines of a session's notes that can be quoted: trimmed, without the empty ones. */
export function noteLines(notes: string): string[] {
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Identifies a session across accounts, as session ids are only unique per account. */
export function practiceKey(ownerId: string, practiceId: string): string {
  return `${ownerId}/${practiceId}`;
}

/** Comments grouped by session (see `practiceKey`), oldest first within each. */
export function commentsByPractice(comments: readonly PracticeComment[]): Map<string, PracticeComment[]> {
  const groups = new Map<string, PracticeComment[]>();
  for (const comment of [...comments].sort((a, b) => a.createdAt - b.createdAt)) {
    const key = practiceKey(comment.practiceOwnerId, comment.practiceId);
    const group = groups.get(key);
    if (group) group.push(comment);
    else groups.set(key, [comment]);
  }
  return groups;
}

/** Comments someone else wrote on `me`'s sessions that `me` hasn't read yet. */
export function unreadFor(comments: readonly PracticeComment[], me: string): PracticeComment[] {
  return comments.filter((c) => c.practiceOwnerId === me && c.authorId !== me && c.seenAt === null);
}

export interface FeedbackCount {
  count: number;
  /** How many of them the session's owner hasn't read (always 0 when someone else is looking). */
  unread: number;
}

/** For each session (by its id: these are one account's), how many comments it has, and unread. */
export function feedbackCounts(comments: readonly PracticeComment[], me: string): Map<string, FeedbackCount> {
  const counts = new Map<string, FeedbackCount>();
  const unread = new Set(unreadFor(comments, me).map((c) => c.id));
  for (const comment of comments) {
    const entry = counts.get(comment.practiceId) ?? { count: 0, unread: 0 };
    entry.count++;
    if (unread.has(comment.id)) entry.unread++;
    counts.set(comment.practiceId, entry);
  }
  return counts;
}

/** How many comments quote each line of the notes. */
export function quoteCounts(comments: readonly PracticeComment[]): Map<string, number> {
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
  comments: readonly PracticeComment[],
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
