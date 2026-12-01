import { ChevronRight, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ClassChip } from '../components/ClassChip';
import { TeacherTabs } from '../components/TeacherTabs';
import { EmptyState, PageHeader, PageLoader, SearchInput, selectClass } from '../components/ui';
import { useAccount } from '../db/auth';
import { useAccountSummaries, useClasses } from '../db/hooks';
import type { AccountSummary, SchoolClass } from '../db/types';
import { loginLabel } from '../lib/accounts';
import { activeClasses, classesOf } from '../lib/classes';
import { cn } from '../lib/cn';
import { useDocumentTitle } from '../lib/hooks';
import { fold } from '../lib/search';
import { formatDay, formatDuration } from '../lib/time';
import { NotFoundPage } from './ErrorPages';

/** Teachers only: every account, to open a student's words and practice history. */
export function StudentsPage() {
  const { isTeacher } = useAccount();
  return isTeacher ? <StudentList /> : <NotFoundPage />;
}

/** In the class filter: everyone, or students in no class at all. */
const ALL = '';
const NO_CLASS = 'none';

function StudentList() {
  useDocumentTitle('Học viên');
  const me = useAccount().id;
  const accounts = useAccountSummaries();
  const classes = useClasses();
  const [query, setQuery] = useState('');
  const [params, setParams] = useSearchParams();

  if (!accounts || !classes) {
    return (
      <>
        <TeacherTabs />
        <PageLoader />
      </>
    );
  }

  const inUse = activeClasses(classes);
  const chosen = params.get('class') ?? ALL;
  const filterClass = classes.find((c) => c.id === chosen);
  const classFilter = filterClass ? filterClass.id : chosen === NO_CLASS ? NO_CLASS : ALL;
  const setClassFilter = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === ALL) next.delete('class');
    else next.set('class', value);
    setParams(next, { replace: true });
  };

  const q = fold(query.trim());
  const matching = accounts.filter((a) => !q || fold(a.displayName).includes(q) || fold(loginLabel(a)).includes(q));
  const students = matching.filter(
    (a) =>
      a.role === 'student' &&
      (classFilter === ALL ||
        (classFilter === NO_CLASS ? classesOf(a.id, inUse).length === 0 : filterClass?.studentIds.includes(a.id))),
  );
  // Teachers aren't in classes, so they're only listed when not looking at one.
  const teachers = classFilter === ALL ? matching.filter((a) => a.role === 'teacher') : [];
  const studentCount = accounts.filter((a) => a.role === 'student').length;
  const nobody = q
    ? `Không có ai khớp với “${query}”.`
    : classFilter === NO_CLASS
      ? 'Học viên nào cũng đã vào lớp.'
      : 'Lớp này chưa có học viên nào.';

  return (
    <>
      <TeacherTabs />
      <PageHeader
        zh="学生"
        title="Học viên"
        description={
          studentCount > 0
            ? `${studentCount} học viên. Mở một học viên để xem từ vựng và lịch sử luyện tập của họ.`
            : undefined
        }
      />
      {studentCount === 0 ? (
        <EmptyState icon={<Users />} title="Chưa có học viên nào">
          Khi học viên tạo tài khoản trên Qinglan Chinese Class, họ sẽ hiện ở đây.
        </EmptyState>
      ) : (
        <div className="mb-6 flex flex-wrap gap-2">
          <SearchInput value={query} onChange={setQuery} label="Tìm học viên" placeholder="Tên, email hoặc tên đăng nhập" />
          {classes.length > 0 && (
            <select
              aria-label="Lọc theo lớp"
              value={classFilter}
              onChange={(event) => setClassFilter(event.target.value)}
              className={cn(selectClass, 'max-sm:w-full')}
            >
              <option value={ALL}>Tất cả lớp</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.archivedAt === null ? c.name : `${c.name} (đã lưu trữ)`}
                </option>
              ))}
              <option value={NO_CLASS}>Chưa vào lớp nào</option>
            </select>
          )}
        </div>
      )}
      <div className="space-y-8">
        {students.length > 0 && (
          <AccountGroup title={`Học viên (${students.length})`} accounts={students} me={me} classes={inUse} />
        )}
        {teachers.length > 0 && (
          <AccountGroup title={`Giáo viên (${teachers.length})`} accounts={teachers} me={me} classes={[]} />
        )}
        {students.length === 0 && teachers.length === 0 && (
          <p className="rounded-3xl border border-dashed border-line px-6 py-12 text-center text-muted">{nobody}</p>
        )}
      </div>
    </>
  );
}

interface AccountGroupProps {
  title: string;
  accounts: AccountSummary[];
  me: string;
  /** The classes in use, to show which each student is in. */
  classes: SchoolClass[];
}

function AccountGroup({ title, accounts, me, classes }: AccountGroupProps) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-sm font-semibold text-muted">{title}</h2>
      <ul className="grid gap-2 md:grid-cols-2">
        {accounts.map((account) => (
          <AccountRow key={account.id} account={account} isMe={account.id === me} classes={classesOf(account.id, classes)} />
        ))}
      </ul>
    </section>
  );
}

function AccountRow({ account, isMe, classes }: { account: AccountSummary; isMe: boolean; classes: SchoolClass[] }) {
  return (
    <li className="group relative flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs transition hover:border-accent/30">
      <Avatar name={account.displayName} />
      <div className="min-w-0 flex-1">
        <Link
          to={`/students/${account.id}`}
          className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
        >
          {account.displayName}
        </Link>
        {isMe && <span className="ml-1.5 text-sm text-muted">(bạn)</span>}
        <p className="truncate py-0.5 text-sm text-muted">{loginLabel(account)}</p>
        <p className="text-sm text-muted">
          {account.wordCount} từ · {account.practiceCount} buổi luyện nói
          {account.lastPracticeAt !== null && ` · gần nhất: ${formatDay(account.lastPracticeAt).toLowerCase()}`}
          {account.spokenSec > 0 && ` · đã nói ${formatDuration(account.spokenSec)}`}
        </p>
        {classes.length > 0 && (
          <p className="mt-1.5 flex flex-wrap gap-1">
            {classes.map((c) => (
              <ClassChip key={c.id} name={c.name} />
            ))}
          </p>
        )}
      </div>
      <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5" />
    </li>
  );
}

/** A circle with the first letter of the given name (the last word, in a Vietnamese name). */
export function Avatar({ name }: { name: string }) {
  const given = name.trim().split(/\s+/).at(-1) ?? '';
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full bg-ai-soft text-lg font-semibold text-ai"
    >
      {[...given][0]?.toUpperCase() ?? '?'}
    </span>
  );
}
