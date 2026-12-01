import { addClassMembers, removeClassMember } from '../db/classes';
import { useAssignments, useClasses } from '../db/hooks';
import type { SchoolClass } from '../db/types';
import { lostOnLeaving } from '../lib/classes';
import { useConfirm, useToast } from './feedback';

/** Teachers only: takes a student out of a class, after saying what they'll stop having. */
export function useRemoveFromClass() {
  const confirm = useConfirm();
  const toast = useToast();
  const assignments = useAssignments();
  const classes = useClasses();

  return async (student: { id: string; displayName: string }, schoolClass: SchoolClass): Promise<void> => {
    const lost = lostOnLeaving(student.id, schoolClass.id, assignments ?? [], classes ?? []);
    const ok = await confirm({
      title: `Đưa ${student.displayName} ra khỏi lớp ${schoolClass.name}?`,
      message:
        lost.length > 0
          ? `${student.displayName} sẽ không còn thấy ${lost.length} bài tập đã giao cho lớp này. Các buổi luyện đã làm vẫn còn trong lịch sử của họ.`
          : `${student.displayName} sẽ không còn ở trong lớp này. Các buổi luyện đã làm vẫn còn trong lịch sử của họ.`,
      confirmLabel: 'Đưa ra khỏi lớp',
      danger: true,
    });
    if (!ok) return;
    try {
      await removeClassMember(schoolClass.id, student.id);
      toast(`Đã đưa ${student.displayName} ra khỏi lớp ${schoolClass.name}`);
    } catch (err) {
      toast(err instanceof Error ? `Không đưa ra khỏi lớp được: ${err.message}` : 'Không đưa ra khỏi lớp được.');
    }
  };
}

/** Teachers only: puts students in a class. Returns whether it worked. */
export function useAddToClass() {
  const toast = useToast();
  return async (studentIds: readonly string[], schoolClass: SchoolClass, who: string): Promise<boolean> => {
    try {
      await addClassMembers(schoolClass.id, studentIds);
      toast(`Đã thêm ${who} vào lớp ${schoolClass.name}`);
      return true;
    } catch (err) {
      toast(err instanceof Error ? `Không thêm vào lớp được: ${err.message}` : 'Không thêm vào lớp được.');
      return false;
    }
  };
}
