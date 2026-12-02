import { describe, expect, it } from 'vitest';
import type { FeedbackComment } from '../db/types';
import {
  awaitingTeacher,
  feedbackCounts,
  groupComments,
  needsFeedback,
  newStudentReplies,
  noteLines,
  quoteCounts,
  unreadFor,
  waitingForFeedback,
} from './feedback';

let next = 0;

function comment(extra: Partial<FeedbackComment> = {}): FeedbackComment {
  return {
    id: `c${next++}`,
    subject: 'practice',
    ownerId: 'an',
    subjectId: 'p1',
    authorId: 'co',
    authorName: 'Cô Lan',
    byTeacher: true,
    body: 'Tốt lắm!',
    quote: null,
    seenAt: null,
    createdAt: 1000,
    ...extra,
  };
}

const reply = (extra: Partial<FeedbackComment> = {}) =>
  comment({ authorId: 'an', authorName: 'An', byTeacher: false, body: 'Em cảm ơn cô', ...extra });

describe('noteLines', () => {
  it('splits notes into trimmed lines, leaving out the empty ones', () => {
    expect(noteLines('  我去学校。\r\n\n  Hôm qua \n\t\n')).toEqual(['我去学校。', 'Hôm qua']);
    expect(noteLines('')).toEqual([]);
  });
});

describe('groupComments', () => {
  it('groups comments by subject, oldest first, keeping accounts and kinds apart', () => {
    const later = comment({ createdAt: 2000 });
    const earlier = comment({ createdAt: 1000 });
    const otherAccount = comment({ ownerId: 'binh' });
    const onWord = comment({ subject: 'word', subjectId: 'p1' });
    const groups = groupComments([later, otherAccount, earlier, onWord]);
    expect(groups.get('practice/an/p1')).toEqual([earlier, later]);
    expect(groups.get('practice/binh/p1')).toEqual([otherAccount]);
    expect(groups.get('word/an/p1')).toEqual([onWord]);
  });
});

describe('unreadFor', () => {
  it('is what others wrote on my sessions that I haven’t read', () => {
    const unread = comment();
    const read = comment({ seenAt: 2000 });
    const mine = reply();
    const onSomeoneElses = comment({ ownerId: 'binh' });
    expect(unreadFor([unread, read, mine, onSomeoneElses], 'an')).toEqual([unread]);
  });
});

describe('feedbackCounts', () => {
  it('counts comments per session, and the owner’s unread ones', () => {
    const counts = feedbackCounts([comment(), comment({ seenAt: 1 }), reply(), comment({ subjectId: 'p2' })], 'an');
    expect(counts.get('p1')).toEqual({ count: 3, unread: 1 });
    expect(counts.get('p2')).toEqual({ count: 1, unread: 1 });
  });

  it('has nothing unread for a teacher looking at a student’s sessions', () => {
    expect(feedbackCounts([comment(), reply()], 'co').get('p1')).toEqual({ count: 2, unread: 0 });
  });
});

describe('quoteCounts', () => {
  it('counts the comments on each quoted line', () => {
    const counts = quoteCounts([comment({ quote: 'A' }), reply({ quote: 'A' }), comment({ quote: 'B' }), comment()]);
    expect([...counts]).toEqual([
      ['A', 2],
      ['B', 1],
    ]);
  });
});

describe('needsFeedback', () => {
  const withNotes = { ownerId: 'an', notes: 'Hôm qua tôi đi học.' };
  const noNotes = { ownerId: 'an', notes: '  ' };

  it('waits for a teacher when there are notes and no response yet', () => {
    expect(needsFeedback(withNotes, [], undefined)).toBe(true);
  });

  it('has nothing to respond to without notes or anything the student wrote', () => {
    expect(needsFeedback(noNotes, [], undefined)).toBe(false);
  });

  it('waits for a teacher when the student asks something, even without notes', () => {
    expect(needsFeedback(noNotes, [reply()], undefined)).toBe(true);
  });

  it('is done once a teacher comments or marks it looked at', () => {
    expect(needsFeedback(withNotes, [comment()], undefined)).toBe(false);
    expect(needsFeedback(withNotes, [], { reviewedAt: 1000 })).toBe(false);
  });

  it('waits again when the student replies after the teacher', () => {
    const thread = [comment({ createdAt: 1000 }), reply({ createdAt: 2000 })];
    expect(needsFeedback(withNotes, thread, undefined)).toBe(true);
    expect(needsFeedback(withNotes, thread, { reviewedAt: 3000 })).toBe(false);
    expect(needsFeedback(withNotes, [...thread, comment({ createdAt: 3000 })], undefined)).toBe(false);
  });

  it('doesn’t count what another teacher wrote as the student', () => {
    const otherTeacher = comment({ authorId: 'thay', createdAt: 2000 });
    expect(needsFeedback(noNotes, [otherTeacher], undefined)).toBe(false);
  });
});

describe('waitingForFeedback', () => {
  const session = (ownerId: string, id: string, endedAt: number, notes = 'Ghi chú') => ({ ownerId, id, endedAt, notes });

  it('lists students’ sessions nobody has responded to, the latest activity first', () => {
    const old = session('an', 'p1', 1000);
    const recent = session('binh', 'p1', 2000);
    const answered = session('an', 'p2', 3000);
    const looked = session('an', 'p3', 4000);
    const empty = session('an', 'p4', 5000, '');
    const teachers = session('co', 'p1', 6000);
    // An asked something under their old session, after Binh's.
    const question = reply({ subjectId: 'p1', createdAt: 2500 });
    const waiting = waitingForFeedback(
      [old, recent, answered, looked, empty, teachers],
      [question, comment({ subjectId: 'p2' })],
      [{ subject: 'practice', ownerId: 'an', subjectId: 'p3', reviewedBy: 'co', reviewedAt: 4500 }],
      new Set(['co']),
    );
    expect(waiting.map((w) => w.practice)).toEqual([old, recent]);
    expect(waiting[0]).toMatchObject({ comments: [question], lastActivity: 2500 });
  });
});

describe('awaitingTeacher', () => {
  it('is true only when the student wrote after the last teacher comment or review', () => {
    const teacherFirst = [comment({ createdAt: 1000 }), reply({ createdAt: 2000 })];
    expect(awaitingTeacher('an', teacherFirst, undefined)).toBe(true);
    expect(awaitingTeacher('an', teacherFirst, { reviewedAt: 3000 })).toBe(false);
    expect(awaitingTeacher('an', [...teacherFirst, comment({ createdAt: 3000 })], undefined)).toBe(false);
  });

  it('is false when only the teacher has written', () => {
    expect(awaitingTeacher('an', [comment()], undefined)).toBe(false);
  });
});

describe('newStudentReplies', () => {
  it('collects unanswered student messages on words and sessions, latest first', () => {
    const onSession = reply({ subject: 'practice', subjectId: 'p1', createdAt: 2000 });
    const onWord = reply({ subject: 'word', subjectId: 'w1', createdAt: 3000 });
    const answered = reply({ subject: 'word', subjectId: 'w2', createdAt: 1000 });
    const teacherAnswer = comment({ subject: 'word', subjectId: 'w2', createdAt: 1500 });
    const onTeacher = reply({ ownerId: 'co', subject: 'word', subjectId: 'w9', createdAt: 9000 });
    const replies = newStudentReplies([onSession, onWord, answered, teacherAnswer, onTeacher], [], new Set(['co']));
    expect(replies.map((r) => [r.subject, r.subjectId])).toEqual([
      ['word', 'w1'],
      ['practice', 'p1'],
    ]);
    expect(replies[0]).toMatchObject({ ownerId: 'an', latest: onWord, count: 1 });
  });

  it('drops anything a teacher has marked looked at since', () => {
    const r = reply({ subject: 'word', subjectId: 'w1', createdAt: 2000 });
    const reviews = [{ subject: 'word' as const, ownerId: 'an', subjectId: 'w1', reviewedBy: 'co', reviewedAt: 3000 }];
    expect(newStudentReplies([r], reviews, new Set(['co']))).toEqual([]);
  });
});
