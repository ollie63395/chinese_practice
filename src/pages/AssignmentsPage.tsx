import { ChevronRight, ClipboardList, FilePenLine, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { assignmentSummary, AssignmentRow } from '../components/AssignmentList';
import { ClassChip } from '../components/ClassChip';
import { buttonClass, EmptyState, MixedText, PageHeader, PageLoader, selectClass } from '../components/ui';
import { useAccount } from '../db/auth';
import { useAssignmentAttempts, useAssignments, useClasses } from '../db/hooks';
import type { Assignment, AssignmentAttempt, SchoolClass } from '../db/types';
import { readDraft, savedLabel, type AssignmentFormDraft } from '../lib/assignmentDraft';
import { countStatuses, progressByStudent, sortForStudent, studentProgress } from '../lib/assignments';
import { cn } from '../lib/cn';
import { useDocumentTitle } from '../lib/hooks';

/** A teacher's assignments with how far their students are, or a student's own assignments. */
export function AssignmentsPage() {
  useDocumentTitle('Bài tập');
  const { isTeacher } = useAccount();
  return isTeacher ? <TeacherAssignments /> : <StudentAssignments />;
}

function TeacherAssignments() {
  const me = useAccount().id;
  const assignments = useAssignments();
  const attempts = useAssignmentAttempts();
  const classes = useClasses();
  const [draft] = useState(() => readDraft(me));
  const [params, setParams] = useSearchParams();
  const newButton = (
    <Link to="/assignments/new" className={buttonClass('primary')}>
      <Plus /> Giao bài mới
    </Link>
  );

  if (!assignments || !attempts || !classes) return <PageLoader />;

  const classById = new Map(classes.map((c) => [c.id, c]));
  // Archived classes are only offered if something was given to them.
  const filterable = classes.filter((c) => c.archivedAt === null || assignments.some((a) => a.classIds.includes(c.id)));
  const filterClass = filterable.find((c) => c.id === params.get('class'));
  const shown = filterClass ? assignments.filter((a) => a.classIds.includes(filterClass.id)) : assignments;
  const setFilter = (classId: string) => {
    const next = new URLSearchParams(params);
    if (classId) next.set('class', classId);
    else next.delete('class');
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        zh="作业"
        title="Bài tập"
        description="Giao bài luyện nói cho học viên, rồi xem ai đã làm xong."
        actions={(assignments.length > 0 || draft) && newButton}
      />
      {assignments.length === 0 && !draft ? (
        <EmptyState icon={<ClipboardList />} title="Chưa giao bài tập nào" action={newButton}>
          Chọn các từ trong kho của bạn hoặc của một học viên, số từ mỗi lần bốc và thời gian nói, rồi giao cho học viên.
        </EmptyState>
      ) : (
        <>
          {filterable.length > 0 && assignments.length > 0 && (
            <div className="mb-5">
              <select
                aria-label="Lọc theo lớp"
                value={filterClass?.id ?? ''}
                onChange={(event) => setFilter(event.target.value)}
                className={cn(selectClass, 'max-sm:w-full')}
              >
                <option value="">Tất cả lớp</option>
                {filterable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.archivedAt === null ? c.name : `${c.name} (đã lưu trữ)`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <ul className="grid gap-2 md:grid-cols-2">
            {draft && !filterClass && <DraftRow draft={draft} />}
            {shown.map((assignment) => (
              <TeacherAssignmentRow
                key={assignment.id}
                assignment={assignment}
                attempts={attempts}
                classes={assignment.classIds.flatMap((id) => classById.get(id) ?? [])}
              />
            ))}
          </ul>
          {filterClass && shown.length === 0 && (
            <p className="rounded-3xl border border-dashed border-line px-6 py-12 text-center text-muted">
              Chưa giao bài nào cho lớp {filterClass.name}.
            </p>
          )}
        </>
      )}
    </>
  );
}

/** The new assignment the teacher started but hasn't given out yet. */
function DraftRow({ draft }: { draft: AssignmentFormDraft }) {
  const title = draft.title.trim();
  return (
    <li className="group relative flex items-center gap-3 rounded-2xl border border-dashed border-accent/40 bg-card p-4 shadow-xs transition hover:border-accent/70">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            to="/assignments/new"
            className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
          >
            {title ? <MixedText>{title}</MixedText> : <span className="text-muted">Bài chưa đặt tên</span>}
          </Link>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-accent-ink">
            <FilePenLine className="size-3.5" aria-hidden />
            Bản nháp
          </span>
        </div>
        <p className="mt-0.5 text-sm text-muted">
          Chưa giao · {savedLabel(draft)}
        </p>
      </div>
      <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5" />
    </li>
  );
}

interface TeacherAssignmentRowProps {
  assignment: Assignment;
  attempts: AssignmentAttempt[];
  /** The classes it's given to. */
  classes: SchoolClass[];
}

function TeacherAssignmentRow({ assignment, attempts, classes }: TeacherAssignmentRowProps) {
  const counts = countStatuses(progressByStudent(assignment, attempts).values());
  const total = assignment.studentIds.length;
  return (
    <li className="group relative flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs transition hover:border-accent/30">
      <div className="min-w-0 flex-1">
        <Link
          to={`/assignments/${assignment.id}`}
          className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
        >
          <MixedText>{assignment.title}</MixedText>
        </Link>
        <p className="py-0.5 text-sm text-muted">{assignmentSummary(assignment)}</p>
        {classes.length > 0 && (
          <p className="mt-1 flex flex-wrap gap-1">
            {classes.map((c) => (
              <ClassChip key={c.id} name={c.name} archived={c.archivedAt !== null} />
            ))}
          </p>
        )}
        <div className="mt-2 flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Đã hoàn thành"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={counts.done}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"
          >
            <div className="h-full rounded-full bg-good" style={{ width: `${total ? (counts.done / total) * 100 : 0}%` }} />
          </div>
          <p className="shrink-0 text-sm text-muted tabular-nums">
            {counts.done}/{total} đã hoàn thành
            {counts.overdue > 0 && <span className="text-danger"> · {counts.overdue} quá hạn</span>}
          </p>
        </div>
      </div>
      <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5" />
    </li>
  );
}

function StudentAssignments() {
  const me = useAccount().id;
  const assignments = useAssignments();
  const attempts = useAssignmentAttempts();

  if (!assignments || !attempts) return <PageLoader />;

  const items = sortForStudent(
    assignments.map((assignment) => ({ assignment, progress: studentProgress(assignment, attempts, me) })),
  );
  const toDo = items.filter((i) => i.progress.status !== 'done');
  const done = items.filter((i) => i.progress.status === 'done');

  return (
    <>
      <PageHeader zh="作业" title="Bài tập" description="Bài luyện nói giáo viên giao cho bạn. Nói đủ thời gian là hoàn thành bài." />
      {items.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title="Chưa có bài tập nào">
          Khi giáo viên giao bài luyện nói cho bạn, bài sẽ hiện ở đây.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {toDo.length > 0 && (
            <section aria-label="Cần làm">
              <h2 className="mb-2 text-sm font-semibold text-muted">Cần làm ({toDo.length})</h2>
              <ul className="grid gap-2 md:grid-cols-2">
                {toDo.map((item) => (
                  <AssignmentRow key={item.assignment.id} {...item} />
                ))}
              </ul>
            </section>
          )}
          {done.length > 0 && (
            <section aria-label="Đã hoàn thành">
              <h2 className="mb-2 text-sm font-semibold text-muted">Đã hoàn thành ({done.length})</h2>
              <ul className="grid gap-2 md:grid-cols-2">
                {done.map((item) => (
                  <AssignmentRow key={item.assignment.id} {...item} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
