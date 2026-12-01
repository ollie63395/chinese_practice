import { check, myId, supabase } from '../lib/supabase';
import type { Database } from './database.types';
import { invalidate } from './store';
import type { Assignment, AssignmentAttempt, AssignmentWord } from './types';

type AssignmentRow = Database['public']['Tables']['assignments']['Row'];

interface AssignmentWithLinks extends AssignmentRow {
  assignment_students: { student_id: string }[];
  assignment_classes: { class_id: string }[];
}

function toAssignment(row: AssignmentWithLinks, recipients: readonly string[]): Assignment {
  return {
    id: row.id,
    teacherId: row.teacher_id,
    title: row.title,
    instructions: row.instructions,
    words: row.words as unknown as AssignmentWord[],
    wordCount: row.word_count,
    timeLimitSec: row.time_limit_sec,
    dueOn: row.due_on,
    studentIds: [...recipients],
    directStudentIds: row.assignment_students.map((s) => s.student_id),
    classIds: row.assignment_classes.map((c) => c.class_id),
    createdAt: Date.parse(row.created_at),
  };
}

/**
 * Every assignment for a teacher; for a student, only those given to them, directly or through a
 * class. Newest first.
 */
export async function fetchAssignments(): Promise<Assignment[]> {
  const [assignments, recipients] = await Promise.all([
    supabase
      .from('assignments')
      .select('*, assignment_students(student_id), assignment_classes(class_id)')
      .order('created_at', { ascending: false }),
    supabase.from('assignment_recipients').select('assignment_id, student_id'),
  ]);
  const given = new Map<string, string[]>();
  for (const { assignment_id, student_id } of check(recipients)) {
    if (!assignment_id || !student_id) continue;
    const students = given.get(assignment_id);
    if (students) students.push(student_id);
    else given.set(assignment_id, [student_id]);
  }
  return check(assignments).map((row) => toAssignment(row, given.get(row.id) ?? []));
}

/**
 * Every session started from an assignment that the signed-in account may see: everyone's for a
 * teacher, their own for a student.
 */
export async function fetchAssignmentAttempts(): Promise<AssignmentAttempt[]> {
  const rows = check(
    await supabase
      .from('practices')
      .select('id, owner_id, assignment_id, started_at, ended_at, spoken_sec, time_limit_sec')
      .not('assignment_id', 'is', null)
      .order('started_at'),
  );
  return rows.map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    assignmentId: row.assignment_id ?? '',
    startedAt: Date.parse(row.started_at),
    endedAt: Date.parse(row.ended_at),
    spokenSec: row.spoken_sec,
    timeLimitSec: row.time_limit_sec,
  }));
}

export interface AssignmentDraft {
  title: string;
  instructions: string;
  words: AssignmentWord[];
  wordCount: number;
  timeLimitSec: number;
  dueOn: string | null;
  /** The students it's given to one by one. */
  studentIds: string[];
  /** The classes it's given to: whoever is in them, now or later. */
  classIds: string[];
}

/** What to add and what to take away to go from `before` to `after`. */
function changes(before: Iterable<string>, after: readonly string[]): { added: string[]; removed: string[] } {
  const was = new Set(before);
  const now = new Set(after);
  return { added: [...now].filter((x) => !was.has(x)), removed: [...was].filter((x) => !now.has(x)) };
}

/**
 * Teachers only: creates an assignment, or changes one of theirs, and who it's given to (students
 * and classes). Returns its id.
 */
export async function saveAssignment(draft: AssignmentDraft, id?: string): Promise<string> {
  const fields = {
    title: draft.title,
    instructions: draft.instructions,
    // Only what a student needs: not the words' tags or pictures.
    words: draft.words.map(({ id: wordId, word, reading, meaning }) => ({ id: wordId, word, reading, meaning })),
    word_count: draft.wordCount,
    time_limit_sec: Math.round(draft.timeLimitSec),
    due_on: draft.dueOn,
    updated_at: new Date().toISOString(),
  };
  try {
    if (!id) {
      const teacher = await myId();
      const { id: newId } = check(
        await supabase.from('assignments').insert({ ...fields, teacher_id: teacher }).select('id').single(),
      );
      try {
        if (draft.studentIds.length > 0) {
          check(
            await supabase
              .from('assignment_students')
              .insert(draft.studentIds.map((student_id) => ({ assignment_id: newId, student_id }))),
          );
        }
        if (draft.classIds.length > 0) {
          check(
            await supabase
              .from('assignment_classes')
              .insert(draft.classIds.map((class_id) => ({ assignment_id: newId, class_id }))),
          );
        }
      } catch (err) {
        // Don't leave behind an assignment nobody has.
        await supabase.from('assignments').delete().eq('id', newId);
        throw err;
      }
      return newId;
    }

    check(await supabase.from('assignments').update(fields).eq('id', id).select('id').single());

    const currentStudents = check(await supabase.from('assignment_students').select('student_id').eq('assignment_id', id));
    const students = changes(
      currentStudents.map((row) => row.student_id),
      draft.studentIds,
    );
    if (students.added.length > 0) {
      check(
        await supabase
          .from('assignment_students')
          .insert(students.added.map((student_id) => ({ assignment_id: id, student_id }))),
      );
    }
    if (students.removed.length > 0) {
      check(await supabase.from('assignment_students').delete().eq('assignment_id', id).in('student_id', students.removed));
    }

    const currentClasses = check(await supabase.from('assignment_classes').select('class_id').eq('assignment_id', id));
    const classes = changes(
      currentClasses.map((row) => row.class_id),
      draft.classIds,
    );
    if (classes.added.length > 0) {
      check(
        await supabase
          .from('assignment_classes')
          .insert(classes.added.map((class_id) => ({ assignment_id: id, class_id }))),
      );
    }
    if (classes.removed.length > 0) {
      check(await supabase.from('assignment_classes').delete().eq('assignment_id', id).in('class_id', classes.removed));
    }
    return id;
  } finally {
    invalidate('assignment');
  }
}

/** Teachers only. Sessions done for it stay in the students' history. */
export async function deleteAssignment(id: string): Promise<void> {
  check(await supabase.from('assignments').delete().eq('id', id));
  invalidate('assignment');
}
