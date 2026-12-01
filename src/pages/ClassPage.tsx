import { Archive, ArchiveRestore, ChevronRight, ClipboardList, Pencil, SearchX, Send, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { assignmentSummary } from '../components/AssignmentList';
import { useAddToClass, useRemoveFromClass } from '../components/classActions';
import { useConfirm, useToast } from '../components/feedback';
import { StudentChecklist } from '../components/StudentChecklist';
import { buttonClass, EmptyState, MixedText, PageHeader, PageLoader, panelClass, Segmented } from '../components/ui';
import { useAccount } from '../db/auth';
import { deleteClass, setClassArchived } from '../db/classes';
import { useAccountSummaries, useAssignmentAttempts, useAssignments, useClasses } from '../db/hooks';
import type { AccountSummary, Assignment, AssignmentAttempt, SchoolClass } from '../db/types';
import { loginLabel } from '../lib/accounts';
import { countStatuses, studentProgress } from '../lib/assignments';
import { cn } from '../lib/cn';
import { useDocumentTitle } from '../lib/hooks';
import { formatDay } from '../lib/time';
import { ClassForm } from './ClassesPage';
import { NotFoundPage } from './ErrorPages';
import { Avatar } from './StudentsPage';

/** Teachers only: who's in a class and the homework given to it. */
export function ClassPage() {
  const { isTeacher } = useAccount();
  const { id = '' } = useParams();
  return isTeacher ? <ClassView key={id} id={id} /> : <NotFoundPage />;
}

function ClassView({ id }: { id: string }) {
  const classes = useClasses();
  const accounts = useAccountSummaries();
  const assignments = useAssignments();
  const attempts = useAssignmentAttempts();
  const schoolClass = classes?.find((c) => c.id === id);
  useDocumentTitle(schoolClass?.name ?? 'Lớp học');

  if (!classes || !accounts || !assignments || !attempts) return <PageLoader />;
  if (!schoolClass) {
    return (
      <EmptyState
        icon={<SearchX />}
        title="Không tìm thấy lớp này"
        action={
          <Link to="/classes" className={buttonClass('secondary')}>
            Quay lại danh sách lớp
          </Link>
        }
      >
        Có thể lớp đã bị xóa.
      </EmptyState>
    );
  }
  return <ClassDetails schoolClass={schoolClass} accounts={accounts} assignments={assignments} attempts={attempts} />;
}

interface ClassDetailsProps {
  schoolClass: SchoolClass;
  accounts: AccountSummary[];
  assignments: Assignment[];
  attempts: AssignmentAttempt[];
}

function ClassDetails({ schoolClass, accounts, assignments, attempts }: ClassDetailsProps) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'assignments' ? 'assignments' : 'students';
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const archived = schoolClass.archivedAt !== null;
  const members = accounts.filter((a) => schoolClass.studentIds.includes(a.id));
  const given = assignments.filter((a) => a.classIds.includes(schoolClass.id));

  const setArchived = async (archive: boolean) => {
    try {
      await setClassArchived(schoolClass.id, archive);
      toast(archive ? `Đã lưu trữ lớp ${schoolClass.name}` : `Đã khôi phục lớp ${schoolClass.name}`);
    } catch (err) {
      toast(err instanceof Error ? `Không lưu được: ${err.message}` : 'Không lưu được lớp.');
    }
  };

  return (
    <>
      <PageHeader
        back={{ to: '/classes', label: 'Lớp học' }}
        zh="班级"
        title={schoolClass.name}
        description={schoolClass.description || undefined}
        actions={
          <ClassActions
            schoolClass={schoolClass}
            given={given.length}
            editing={editing}
            onEdit={() => setEditing((e) => !e)}
            onArchive={(archive) => void setArchived(archive)}
          />
        }
      />

      {archived && (
        <div role="status" className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-sunken px-4 py-3 text-sm">
          <Archive className="size-4 shrink-0 text-muted" aria-hidden />
          <p className="min-w-0 flex-1">
            Lớp này đã được lưu trữ {formatDay(schoolClass.archivedAt ?? 0).toLowerCase()}. Lớp không hiện khi giao bài hay
            thêm học viên vào lớp, nhưng học viên vẫn thấy các bài đã giao cho lớp.
          </p>
          <button type="button" onClick={() => void setArchived(false)} className={buttonClass('secondary', 'sm')}>
            <ArchiveRestore /> Khôi phục
          </button>
        </div>
      )}

      {editing && <ClassForm existing={schoolClass} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />}

      <div className="mb-5">
        <Segmented
          label="Xem"
          value={tab}
          onChange={(value) => {
            const next = new URLSearchParams(params);
            if (value === 'students') next.delete('tab');
            else next.set('tab', value);
            setParams(next, { replace: true });
          }}
          options={[
            { value: 'students', label: `Học viên (${members.length})` },
            { value: 'assignments', label: `Bài tập (${given.length})` },
          ]}
        />
      </div>

      {tab === 'students' ? (
        <Members schoolClass={schoolClass} accounts={accounts} members={members} given={given} attempts={attempts} />
      ) : (
        <ClassAssignments schoolClass={schoolClass} given={given} attempts={attempts} />
      )}
    </>
  );
}

interface ClassActionsProps {
  schoolClass: SchoolClass;
  /** How many assignments are given to it. */
  given: number;
  editing: boolean;
  onEdit: () => void;
  onArchive: (archive: boolean) => void;
}

function ClassActions({ schoolClass, given, editing, onEdit, onArchive }: ClassActionsProps) {
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const archived = schoolClass.archivedAt !== null;

  const remove = async () => {
    const ok = await confirm({
      title: `Xóa lớp ${schoolClass.name}?`,
      message: (
        <>
          {given > 0
            ? `Học viên trong lớp sẽ không còn thấy ${given} bài tập đã giao cho lớp này, trừ bài được giao riêng cho họ. `
            : ''}
          Các buổi luyện đã làm vẫn còn trong lịch sử của học viên.
          {!archived && ' Nếu lớp đã học xong, bạn có thể lưu trữ lớp thay vì xóa.'}
        </>
      ),
      confirmLabel: 'Xóa lớp',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteClass(schoolClass.id);
    } catch (err) {
      toast(err instanceof Error ? `Không xóa được: ${err.message}` : 'Không xóa được lớp.');
      return;
    }
    toast(`Đã xóa lớp ${schoolClass.name}`);
    void navigate('/classes', { replace: true });
  };

  return (
    <>
      <button type="button" aria-expanded={editing} onClick={onEdit} className={buttonClass('secondary')}>
        <Pencil /> Đổi tên
      </button>
      {!archived && (
        <button type="button" onClick={() => onArchive(true)} className={buttonClass('secondary')}>
          <Archive /> Lưu trữ
        </button>
      )}
      <button type="button" onClick={() => void remove()} className={buttonClass('danger')}>
        <Trash2 /> Xóa
      </button>
    </>
  );
}

interface MembersProps {
  schoolClass: SchoolClass;
  accounts: AccountSummary[];
  members: AccountSummary[];
  given: Assignment[];
  attempts: AssignmentAttempt[];
}

function Members({ schoolClass, accounts, members, given, attempts }: MembersProps) {
  const [adding, setAdding] = useState(false);
  const removeFromClass = useRemoveFromClass();
  const others = accounts.filter((a) => a.role === 'student' && !schoolClass.studentIds.includes(a.id));

  return (
    <div className="space-y-4">
      <button
        type="button"
        aria-expanded={adding}
        onClick={() => setAdding((a) => !a)}
        disabled={others.length === 0}
        title={others.length === 0 ? 'Mọi học viên đều đã ở trong lớp này' : undefined}
        className={buttonClass('secondary')}
      >
        <UserPlus /> Thêm học viên
      </button>
      {adding && <AddMembers schoolClass={schoolClass} students={others} onDone={() => setAdding(false)} />}

      {members.length === 0 ? (
        <EmptyState icon={<Users />} title="Lớp chưa có học viên nào">
          Thêm học viên vào lớp để họ nhận được các bài tập giao cho lớp.
        </EmptyState>
      ) : (
        <ul aria-label="Học viên trong lớp" className="grid gap-2 md:grid-cols-2">
          {members.map((student) => {
            const done = given.filter((a) => studentProgress(a, attempts, student.id).status === 'done').length;
            return (
              <li key={student.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs">
                <Avatar name={student.displayName} />
                <div className="min-w-0 flex-1">
                  <Link to={`/students/${student.id}`} className="font-semibold hover:underline">
                    {student.displayName}
                  </Link>
                  <p className="truncate py-0.5 text-sm text-muted">{loginLabel(student)}</p>
                  {given.length > 0 && (
                    <p className="text-sm text-muted tabular-nums">
                      {done}/{given.length} bài của lớp đã xong
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void removeFromClass(student, schoolClass)}
                  title="Đưa ra khỏi lớp"
                  aria-label={`Đưa ${student.displayName} ra khỏi lớp`}
                  className={buttonClass('ghost-danger', 'icon')}
                >
                  <UserMinus />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function AddMembers({ schoolClass, students, onDone }: { schoolClass: SchoolClass; students: AccountSummary[]; onDone: () => void }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const addToClass = useAddToClass();

  const add = async () => {
    setSaving(true);
    const ok = await addToClass([...selected], schoolClass, `${selected.size} học viên`);
    setSaving(false);
    if (ok) onDone();
  };

  return (
    <section aria-label="Thêm học viên vào lớp" className={cn(panelClass, 'animate-rise space-y-3 p-5')}>
      <StudentChecklist students={students} selected={selected} onChange={setSelected} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void add()} disabled={saving || selected.size === 0} className={buttonClass('primary')}>
          <UserPlus /> Thêm {selected.size > 0 ? `${selected.size} học viên` : 'vào lớp'}
        </button>
        <button type="button" onClick={onDone} className={buttonClass('ghost')}>
          Hủy
        </button>
      </div>
    </section>
  );
}

function ClassAssignments({ schoolClass, given, attempts }: { schoolClass: SchoolClass; given: Assignment[]; attempts: AssignmentAttempt[] }) {
  const giveButton = (
    <Link to={`/assignments/new?class=${schoolClass.id}`} className={buttonClass('primary')}>
      <Send /> Giao bài cho lớp này
    </Link>
  );
  const archived = schoolClass.archivedAt !== null;

  if (given.length === 0) {
    return (
      <EmptyState icon={<ClipboardList />} title="Chưa giao bài nào cho lớp này" action={!archived && giveButton}>
        Bài giao cho lớp đến với mọi học viên trong lớp, kể cả những người vào lớp sau.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      {!archived && giveButton}
      <ul aria-label="Bài tập của lớp" className="grid gap-2 md:grid-cols-2">
        {given.map((assignment) => {
          const total = schoolClass.studentIds.length;
          const counts = countStatuses(schoolClass.studentIds.map((s) => studentProgress(assignment, attempts, s)));
          return (
            <li
              key={assignment.id}
              className="group relative flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs transition hover:border-accent/30"
            >
              <div className="min-w-0 flex-1">
                <Link
                  to={`/assignments/${assignment.id}?class=${schoolClass.id}`}
                  className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
                >
                  <MixedText>{assignment.title}</MixedText>
                </Link>
                <p className="py-0.5 text-sm text-muted">{assignmentSummary(assignment)}</p>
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
        })}
      </ul>
    </div>
  );
}
