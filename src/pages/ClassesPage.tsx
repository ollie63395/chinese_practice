import { Archive, ChevronRight, Plus, School } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useToast } from '../components/feedback';
import { TeacherTabs } from '../components/TeacherTabs';
import { buttonClass, EmptyState, ErrorNotice, Field, inputClass, PageHeader, PageLoader, panelClass } from '../components/ui';
import { useAccount } from '../db/auth';
import { createClass, updateClass } from '../db/classes';
import { useAssignments, useClasses } from '../db/hooks';
import type { Assignment, SchoolClass } from '../db/types';
import { activeClasses } from '../lib/classes';
import { cn } from '../lib/cn';
import { useDocumentTitle } from '../lib/hooks';
import { NotFoundPage } from './ErrorPages';

/** Teachers only: every class, to open one or make a new one. */
export function ClassesPage() {
  const { isTeacher } = useAccount();
  return isTeacher ? <ClassList /> : <NotFoundPage />;
}

function ClassList() {
  useDocumentTitle('Lớp học');
  const classes = useClasses();
  const assignments = useAssignments();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  if (!classes || !assignments) {
    return (
      <>
        <TeacherTabs />
        <PageLoader />
      </>
    );
  }

  const active = activeClasses(classes);
  const archived = classes.filter((c) => c.archivedAt !== null);
  const newButton = (
    <button type="button" aria-expanded={creating} onClick={() => setCreating((c) => !c)} className={buttonClass('primary')}>
      <Plus /> Tạo lớp
    </button>
  );

  return (
    <>
      <TeacherTabs />
      <PageHeader
        zh="班级"
        title="Lớp học"
        description="Xếp học viên vào lớp để giao bài cho cả lớp một lần và xem tiến độ theo lớp."
        actions={(classes.length > 0 || creating) && newButton}
      />
      {creating && (
        <ClassForm
          onCancel={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            void navigate(`/classes/${id}`);
          }}
        />
      )}
      {classes.length === 0 && !creating ? (
        <EmptyState icon={<School />} title="Chưa có lớp nào" action={newButton}>
          Tạo một lớp, thêm học viên vào đó, rồi giao bài cho cả lớp. Học viên vào lớp sau cũng sẽ nhận được bài của lớp.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {active.length > 0 ? (
            <ul aria-label="Lớp học" className="grid gap-2 md:grid-cols-2">
              {active.map((schoolClass) => (
                <ClassRow key={schoolClass.id} schoolClass={schoolClass} assignments={assignments} />
              ))}
            </ul>
          ) : (
            !creating && (
              <p className="rounded-3xl border border-dashed border-line px-6 py-12 text-center text-muted">
                Mọi lớp đều đã được lưu trữ.
              </p>
            )
          )}
          {archived.length > 0 && (
            <details className="group">
              <summary className="mb-2 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-muted">
                <Archive className="size-4" aria-hidden /> Lớp đã lưu trữ ({archived.length})
              </summary>
              <ul aria-label="Lớp đã lưu trữ" className="grid gap-2 md:grid-cols-2">
                {archived.map((schoolClass) => (
                  <ClassRow key={schoolClass.id} schoolClass={schoolClass} assignments={assignments} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </>
  );
}

function ClassRow({ schoolClass, assignments }: { schoolClass: SchoolClass; assignments: Assignment[] }) {
  const given = assignments.filter((a) => a.classIds.includes(schoolClass.id)).length;
  return (
    <li
      className={cn(
        'group relative flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs transition hover:border-accent/30',
        schoolClass.archivedAt !== null && 'opacity-75',
      )}
    >
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
        <School className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <Link
          to={`/classes/${schoolClass.id}`}
          className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
        >
          {schoolClass.name}
        </Link>
        {schoolClass.description && <p className="truncate py-0.5 text-sm text-muted">{schoolClass.description}</p>}
        <p className="text-sm text-muted">
          {schoolClass.studentIds.length} học viên · {given} bài tập
        </p>
      </div>
      <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5" />
    </li>
  );
}

interface ClassFormProps {
  /** The class being renamed; left out to make a new one. */
  existing?: SchoolClass;
  onCancel: () => void;
  /** With the class's id. */
  onSaved: (id: string) => void;
}

/** A class's name and description, for a new class or renaming one. */
export function ClassForm({ existing, onCancel, onSaved }: ClassFormProps) {
  const toast = useToast();
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const fields = { name: name.trim().replace(/\s+/g, ' '), description: description.trim() };
    if (!fields.name) {
      setProblem('Hãy đặt tên cho lớp.');
      return;
    }
    setSaving(true);
    try {
      if (existing) {
        await updateClass(existing.id, fields);
        toast('Đã lưu lớp');
        onSaved(existing.id);
      } else {
        const id = await createClass(fields);
        toast(`Đã tạo lớp ${fields.name}`);
        onSaved(id);
      }
    } catch (err) {
      setProblem(err instanceof Error ? `Không lưu được: ${err.message}` : 'Không lưu được lớp.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className={cn(panelClass, 'mb-6 max-w-2xl animate-rise space-y-4 p-5')}>
      <Field label="Tên lớp" htmlFor="class-name">
        <input
          id="class-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          placeholder="Ví dụ: HSK 1 – tối thứ Ba"
          autoFocus
          className={inputClass}
        />
      </Field>
      <Field label="Mô tả" htmlFor="class-description" optional>
        <textarea
          id="class-description"
          rows={2}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={1000}
          placeholder="Lịch học, giáo trình…"
          className={cn(inputClass, 'resize-y')}
        />
      </Field>
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className={buttonClass('primary')}>
          {existing ? 'Lưu' : 'Tạo lớp'}
        </button>
        <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
          Hủy
        </button>
      </div>
    </form>
  );
}
