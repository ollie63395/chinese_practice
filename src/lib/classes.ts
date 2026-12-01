import type { Assignment, SchoolClass } from '../db/types';

/** Classes by name, as a Vietnamese reader expects. */
export function sortClasses<T extends Pick<SchoolClass, 'name'>>(classes: readonly T[]): T[] {
  return [...classes].sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
}

/** The classes still in use: not archived. */
export function activeClasses<T extends Pick<SchoolClass, 'archivedAt'>>(classes: readonly T[]): T[] {
  return classes.filter((c) => c.archivedAt === null);
}

/** The classes a student is in. */
export function classesOf<T extends Pick<SchoolClass, 'studentIds'>>(studentId: string, classes: readonly T[]): T[] {
  return classes.filter((c) => c.studentIds.includes(studentId));
}

/**
 * Everyone given something that goes to these students one by one and to these classes: the
 * students themselves, plus whoever is in the classes now. Classes not in `classes` add no one.
 */
export function recipientsOf(
  studentIds: Iterable<string>,
  classIds: Iterable<string>,
  classes: readonly Pick<SchoolClass, 'id' | 'studentIds'>[],
): Set<string> {
  const recipients = new Set(studentIds);
  const wanted = new Set(classIds);
  for (const c of classes) {
    if (!wanted.has(c.id)) continue;
    for (const student of c.studentIds) recipients.add(student);
  }
  return recipients;
}

/**
 * The assignments a student stops having when taken out of a class: those given to that class
 * that aren't also given to them directly or through another class they're in.
 */
export function lostOnLeaving<T extends Pick<Assignment, 'classIds' | 'directStudentIds'>>(
  studentId: string,
  classId: string,
  assignments: readonly T[],
  classes: readonly Pick<SchoolClass, 'id' | 'studentIds'>[],
): T[] {
  const otherClasses = new Set(classes.filter((c) => c.id !== classId && c.studentIds.includes(studentId)).map((c) => c.id));
  return assignments.filter(
    (a) =>
      a.classIds.includes(classId) &&
      !a.directStudentIds.includes(studentId) &&
      !a.classIds.some((other) => otherClasses.has(other)),
  );
}
