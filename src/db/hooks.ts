import { useEffect, useMemo, useState } from 'react';
import { newStudentReplies, unreadFor, waitingForFeedback, type StudentReply } from '../lib/feedback';
import { countTags } from '../lib/tags';
import { formatDay, formatTime } from '../lib/time';
import { fetchAssignmentAttempts, fetchAssignments } from './assignments';
import { useAccount } from './auth';
import { fetchClasses } from './classes';
import { fetchComments, fetchFeedbackQueue, fetchReviews, markCommentsSeen } from './feedback';
import type { CommentSubject, FeedbackComment } from './types';
import { fetchPractice, fetchPractices } from './practices';
import { fetchAccountSummaries, fetchProfile } from './profiles';
import { useQuery } from './store';
import type { AssignmentWord, Word } from './types';
import { fetchWordOwners, fetchWords } from './words';

// Cache keys start with the owner's id, so a change to one account reloads only what shows it.

/** An account's words (the signed-in one's by default), newest first. `undefined` while loading. */
export function useWords(ownerId?: string): Word[] | undefined {
  const owner = useOwner(ownerId);
  return useQuery(`${owner}/words`, () => fetchWords(owner));
}

/** An account's practice logs (the signed-in one's by default), newest first. `undefined` while loading. */
export function usePractices(ownerId?: string) {
  const owner = useOwner(ownerId);
  return useQuery(`${owner}/practices`, () => fetchPractices(owner));
}

/** One practice log: `undefined` while loading, `null` if there's no such log. */
export function usePractice(ownerId: string, id: string) {
  return useQuery(`${ownerId}/practice/${id}`, () => fetchPractice(ownerId, id));
}

/** `undefined` while loading, `null` if there's no such account (or it can't be seen). */
export function useProfile(id: string) {
  return useQuery(`${id}/profile`, () => fetchProfile(id));
}

/** Every account with its totals. Only teachers see anyone but themselves. */
export function useAccountSummaries() {
  return useQuery('accounts', fetchAccountSummaries);
}

/** Every assignment for a teacher; for a student, those given to them. Newest first. */
export function useAssignments() {
  return useQuery('assignments', fetchAssignments);
}

/** Sessions started from assignments: everyone's for a teacher, a student's own for them. */
export function useAssignmentAttempts() {
  return useQuery('assignment-attempts', fetchAssignmentAttempts);
}

/** Every class for a teacher (archived ones too); for a student, the classes they're in. By name. */
export function useClasses() {
  return useQuery('classes', fetchClasses);
}

/** The comments on an account's practice sessions (the signed-in one's by default), oldest first. */
export function useComments(ownerId?: string) {
  const owner = useOwner(ownerId);
  return useQuery(`${owner}/comments`, () => fetchComments('practice', owner));
}

/** The comments on an account's words (the signed-in one's by default), oldest first. */
export function useWordComments(ownerId?: string) {
  const owner = useOwner(ownerId);
  return useQuery(`${owner}/word-comments`, () => fetchComments('word', owner));
}

/** Teachers only: an account's sessions or words marked as looked at. `null` skips loading (students). */
export function useReviews(subject: CommentSubject, ownerId: string | null) {
  const key = subject === 'word' ? 'word-reviews' : 'reviews';
  return useQuery(ownerId === null ? null : `${ownerId}/${key}`, () => fetchReviews(subject, ownerId ?? ''));
}

/** How far back the teacher's list of sessions waiting for feedback looks. */
export const FEEDBACK_DAYS = 30;

/**
 * Teachers only: recent sessions with their comments and reviews, to find those waiting for
 * feedback. `null` skips loading (for students).
 */
export function useFeedbackQueue(enabled = true) {
  return useQuery(enabled ? 'feedback-queue' : null, () =>
    fetchFeedbackQueue(Date.now() - FEEDBACK_DAYS * 24 * 60 * 60 * 1000),
  );
}

/**
 * Teachers only: students' recent sessions waiting for feedback, the latest activity first.
 * `undefined` while loading, and always for students (`enabled` false).
 */
export function useFeedbackWaiting(enabled = true) {
  const queue = useFeedbackQueue(enabled);
  // The same list as useAccountSummaries(), to leave teachers' own sessions out.
  const accounts = useQuery(enabled ? 'accounts' : null, fetchAccountSummaries);
  return useMemo(() => {
    if (!queue || !accounts) return undefined;
    const teachers = new Set(accounts.filter((a) => a.role === 'teacher').map((a) => a.id));
    return waitingForFeedback(queue.practices, queue.comments, queue.reviews, teachers);
  }, [queue, accounts]);
}

/** A student's unanswered reply, with what a teacher needs to show and open it. */
export interface NewReplyItem extends StudentReply {
  studentName: string;
  /** "Buổi luyện …" or "Từ 学校". */
  label: string;
  /** Where the teacher opens the thread. */
  to: string;
}

/**
 * Teachers only: students' recent sessions and words with a reply no teacher has answered yet,
 * latest first. `undefined` while loading, and always for students (`enabled` false).
 */
export function useNewReplies(enabled = true): NewReplyItem[] | undefined {
  const queue = useFeedbackQueue(enabled);
  const accounts = useQuery(enabled ? 'accounts' : null, fetchAccountSummaries);
  return useMemo(() => {
    if (!queue || !accounts) return undefined;
    const teachers = new Set(accounts.filter((a) => a.role === 'teacher').map((a) => a.id));
    const names = new Map(accounts.map((a) => [a.id, a.displayName]));
    const startedAt = new Map(queue.practices.map((p) => [p.id, p.startedAt]));
    const wordText = new Map(queue.words.map((w) => [`${w.ownerId}/${w.id}`, w.word]));
    return newStudentReplies(queue.comments, queue.reviews, teachers).map((reply) => {
      const onWord = reply.subject === 'word';
      const word = onWord ? wordText.get(`${reply.ownerId}/${reply.subjectId}`) : undefined;
      const started = startedAt.get(reply.subjectId);
      return {
        ...reply,
        studentName: names.get(reply.ownerId) ?? 'Học viên',
        label: onWord
          ? word
            ? `Từ ${word}`
            : 'Một từ'
          : started === undefined
            ? 'Buổi luyện nói'
            : `Buổi luyện ${formatDay(started).toLowerCase()} lúc ${formatTime(started)}`,
        to: onWord ? `/students/${reply.ownerId}/words/${reply.subjectId}` : `/students/${reply.ownerId}/history/${reply.subjectId}`,
      };
    });
  }, [queue, accounts]);
}

/**
 * Teachers only: for some of these words, the owner of every bank that has it, to tell whose bank
 * they came from. A sample is enough for that, and keeps the request small. `undefined` while
 * loading, or while there are no words to look up.
 */
export function useWordOwners(words: readonly AssignmentWord[] | undefined) {
  const sample = words?.slice(0, 20).map(({ id, word }) => ({ id, word }));
  return useQuery(sample ? `word-owners/${JSON.stringify(sample)}` : null, () => fetchWordOwners(sample ?? []));
}

export function useTagCounts(words: Word[] | undefined) {
  return useMemo(() => countTags(words ?? []), [words]);
}

function useOwner(ownerId: string | undefined): string {
  const me = useAccount().id;
  return ownerId ?? me;
}

/**
 * For the owner of a session or word (`subjectId` is null for anyone else): the comments they
 * hadn't read when they opened it, to show as new. They're marked read straight away, so the
 * alerts elsewhere clear, while the "Mới" marks here stay until the page is left.
 */
export function useFreshComments(
  subject: CommentSubject,
  subjectId: string | null,
  comments: readonly FeedbackComment[] | undefined,
  me: string,
): ReadonlySet<string> {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const unread = subjectId && comments ? unreadFor(comments, me) : [];
  const unseen = unread.filter((c) => !fresh.has(c.id));
  if (unseen.length > 0) setFresh(new Set([...fresh, ...unseen.map((c) => c.id)]));
  const unreadKey = unread.map((c) => c.id).join(',');
  useEffect(() => {
    // If it fails, they're still unread and it's tried again next time.
    if (subjectId && unreadKey) markCommentsSeen(subject, subjectId).catch(() => undefined);
  }, [subject, subjectId, unreadKey]);
  return fresh;
}
