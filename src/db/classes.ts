import { sortClasses } from '../lib/classes';
import { check, supabase } from '../lib/supabase';
import type { Database } from './database.types';
import { invalidate } from './store';
import type { SchoolClass } from './types';

type ClassRow = Database['public']['Tables']['classes']['Row'];

function toClass(row: ClassRow & { class_members: { student_id: string }[] }): SchoolClass {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    archivedAt: row.archived_at ? Date.parse(row.archived_at) : null,
    studentIds: row.class_members.map((m) => m.student_id),
    createdAt: Date.parse(row.created_at),
  };
}

/** Every class for a teacher; for a student, the classes they're in. By name. */
export async function fetchClasses(): Promise<SchoolClass[]> {
  const rows = check(await supabase.from('classes').select('*, class_members(student_id)'));
  return sortClasses(rows.map(toClass));
}

/** Who's in a class decides who has its homework, so a change to either reloads both. */
function classesChanged(): void {
  invalidate('classes');
  invalidate('assignment');
}

export interface ClassFields {
  name: string;
  description: string;
}

/** Teachers only. Returns the new class's id. */
export async function createClass(fields: ClassFields, studentIds: readonly string[] = []): Promise<string> {
  try {
    const { id } = check(await supabase.from('classes').insert(fields).select('id').single());
    if (studentIds.length > 0) await addClassMembers(id, studentIds);
    return id;
  } finally {
    classesChanged();
  }
}

/** Teachers only. */
export async function updateClass(id: string, fields: ClassFields): Promise<void> {
  check(await supabase.from('classes').update(fields).eq('id', id).select('id').single());
  classesChanged();
}

/** Teachers only. An archived class is hidden from what's picked from, but its students keep its homework. */
export async function setClassArchived(id: string, archived: boolean): Promise<void> {
  const archived_at = archived ? new Date().toISOString() : null;
  check(await supabase.from('classes').update({ archived_at }).eq('id', id).select('id').single());
  classesChanged();
}

/** Teachers only. Its students stop having the homework given to it, unless it was also given to them directly. */
export async function deleteClass(id: string): Promise<void> {
  check(await supabase.from('classes').delete().eq('id', id));
  classesChanged();
}

/** Teachers only. Students already in the class are left as they are. */
export async function addClassMembers(classId: string, studentIds: readonly string[]): Promise<void> {
  if (studentIds.length === 0) return;
  try {
    check(
      await supabase
        .from('class_members')
        .upsert(
          studentIds.map((student_id) => ({ class_id: classId, student_id })),
          { onConflict: 'class_id,student_id', ignoreDuplicates: true },
        ),
    );
  } finally {
    classesChanged();
  }
}

/** Teachers only. The sessions the student did for the class's homework stay in their history. */
export async function removeClassMember(classId: string, studentId: string): Promise<void> {
  check(await supabase.from('class_members').delete().eq('class_id', classId).eq('student_id', studentId));
  classesChanged();
}
