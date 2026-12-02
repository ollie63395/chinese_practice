import { CheckCheck, ClipboardList, Inbox, MessageSquare, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ClassChip } from '../components/ClassChip';
import { useToast } from '../components/feedback';
import { TeacherTabs } from '../components/TeacherTabs';
import { buttonClass, EmptyState, FloatingBar, MixedText, PageHeader, PageLoader, selectClass } from '../components/ui';
import { useAccount } from '../db/auth';
import { markReviewed, unmarkReviewed, type OwnedPracticeLog } from '../db/feedback';
import { FEEDBACK_DAYS, useAccountSummaries, useAssignments, useClasses, useFeedbackWaiting } from '../db/hooks';
import type { SchoolClass } from '../db/types';
import { activeClasses, classesOf } from '../lib/classes';
import { cn } from '../lib/cn';
import { noteLines, type WaitingSession } from '../lib/feedback';
import { useDocumentTitle } from '../lib/hooks';
import { formatDay, formatTime } from '../lib/time';
import { NotFoundPage } from './ErrorPages';
import { Avatar } from './StudentsPage';

/** Teachers only: students' recent sessions that wait for someone to give feedback. */
export function FeedbackPage() {
  const { isTeacher } = useAccount();
  return isTeacher ? <FeedbackInbox /> : <NotFoundPage />;
}

interface Marked {
  ownerId: string;
  practiceId: string;
  name: string;
}

function FeedbackInbox() {
  useDocumentTitle('Cần nhận xét');
  const waiting = useFeedbackWaiting();
  const accounts = useAccountSummaries();
  const classes = useClasses();
  const assignments = useAssignments();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [marked, setMarked] = useState<Marked | null>(null);
  const [undoing, setUndoing] = useState(false);

  if (!waiting || !accounts || !classes || !assignments) {
    return (
      <>
        <TeacherTabs />
        <PageLoader />
      </>
    );
  }

  const names = new Map(accounts.map((a) => [a.id, a.displayName]));
  const titles = new Map(assignments.map((a) => [a.id, a.title]));
  const inUse = activeClasses(classes);
  const filterClass = inUse.find((c) => c.id === params.get('class'));
  const onlyAssignments = params.get('only') === 'assignments';
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const shown = waiting.filter(
    ({ practice }) =>
      (!filterClass || filterClass.studentIds.includes(practice.ownerId)) && (!onlyAssignments || practice.assignmentId),
  );

  const undo = async () => {
    if (!marked) return;
    setUndoing(true);
    try {
      await unmarkReviewed('practice', marked.ownerId, marked.practiceId);
      setMarked(null);
    } catch (err) {
      toast(err instanceof Error ? `Không hoàn tác được: ${err.message}` : 'Không hoàn tác được.');
    } finally {
      setUndoing(false);
    }
  };

  return (
    <>
      <TeacherTabs />
      <PageHeader
        zh="批改"
        title="Cần nhận xét"
        description={`Các buổi luyện nói trong ${FEEDBACK_DAYS} ngày qua có ghi chú hoặc câu hỏi của học viên mà chưa giáo viên nào trả lời. Nhận xét, hoặc đánh dấu đã xem, để bỏ buổi đó khỏi danh sách.`}
      />

      {waiting.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {inUse.length > 0 && (
            <select
              aria-label="Lọc theo lớp"
              value={filterClass?.id ?? ''}
              onChange={(event) => setParam('class', event.target.value || null)}
              className={cn(selectClass, 'max-sm:w-full')}
            >
              <option value="">Tất cả lớp</option>
              {inUse.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            aria-pressed={onlyAssignments}
            onClick={() => setParam('only', onlyAssignments ? null : 'assignments')}
            className={cn(buttonClass('secondary'), 'aria-pressed:border-accent aria-pressed:bg-accent-soft')}
          >
            <ClipboardList /> Chỉ bài tập
          </button>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyState icon={<Inbox />} title={waiting.length === 0 ? 'Không có buổi nào cần nhận xét' : 'Không có buổi nào ở đây'}>
          {waiting.length === 0
            ? 'Khi học viên luyện nói có ghi chú, hoặc hỏi bạn dưới một buổi luyện, buổi đó sẽ hiện ở đây.'
            : 'Mọi buổi cần nhận xét đều ngoài bộ lọc này.'}
        </EmptyState>
      ) : (
        <ul aria-label="Buổi cần nhận xét" className="space-y-2">
          {shown.map((item) => {
            const name = names.get(item.practice.ownerId) ?? 'Học viên';
            return (
              <InboxRow
                key={`${item.practice.ownerId}/${item.practice.id}`}
                item={item}
                name={name}
                classes={classesOf(item.practice.ownerId, inUse)}
                assignmentTitle={item.practice.assignmentId ? titles.get(item.practice.assignmentId) : undefined}
                onMarked={() => setMarked({ ownerId: item.practice.ownerId, practiceId: item.practice.id, name })}
              />
            );
          })}
        </ul>
      )}

      {marked && (
        <>
          {/* Room to scroll the last rows clear of the bar. */}
          <div className="h-16" />
          <FloatingBar>
            <p className="mr-auto text-sm font-medium" role="status">
              Đã đánh dấu đã xem buổi luyện của {marked.name}
            </p>
            <button type="button" disabled={undoing} onClick={() => void undo()} className={buttonClass('secondary', 'sm')}>
              <Undo2 /> {undoing ? 'Đang hoàn tác…' : 'Hoàn tác'}
            </button>
            <button type="button" disabled={undoing} onClick={() => setMarked(null)} aria-label="Đóng" className={buttonClass('ghost', 'icon')}>
              <X />
            </button>
          </FloatingBar>
        </>
      )}
    </>
  );
}

interface InboxRowProps {
  item: WaitingSession<OwnedPracticeLog>;
  name: string;
  classes: SchoolClass[];
  /** Set for a session done for an assignment that's still there. */
  assignmentTitle?: string;
  onMarked: () => void;
}

function InboxRow({ item, name, classes, assignmentTitle, onMarked }: InboxRowProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { practice, comments } = item;
  // What the student wrote last under the session, if it's what's waiting for an answer.
  const question = comments.filter((c) => c.authorId === practice.ownerId && !c.byTeacher).at(-1);
  const answered = comments.some((c) => c.byTeacher);
  const notes = noteLines(practice.notes);
  const shownWords = practice.words.slice(0, 6);

  const mark = async () => {
    setBusy(true);
    try {
      await markReviewed('practice', practice.ownerId, practice.id);
      onMarked();
    } catch (err) {
      toast(err instanceof Error ? `Không lưu được: ${err.message}` : 'Không lưu được.');
      setBusy(false);
    }
  };

  return (
    <li className="group relative flex min-w-0 items-start gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs transition hover:border-accent/30">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            to={`/students/${practice.ownerId}/history/${practice.id}`}
            className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
          >
            {name}
          </Link>
          <span className="text-sm text-muted">
            {formatDay(practice.startedAt)} lúc {formatTime(practice.startedAt)}
          </span>
          {classes.map((c) => (
            <ClassChip key={c.id} name={c.name} />
          ))}
        </div>
        {assignmentTitle && (
          <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted">
            <ClipboardList className="size-3.5" aria-hidden />
            <MixedText>{assignmentTitle}</MixedText>
          </p>
        )}
        {question ? (
          <p className="mt-1.5 line-clamp-2 text-sm">
            <span className="inline-flex items-center gap-1 font-medium text-accent-ink">
              <MessageSquare className="size-3.5" aria-hidden />
              {answered ? 'Học viên trả lời:' : 'Học viên hỏi:'}
            </span>{' '}
            <MixedText>{question.body}</MixedText>
          </p>
        ) : (
          notes.length > 0 && (
            <p className="mt-1.5 line-clamp-2 text-sm text-muted">
              <MixedText>{notes.join(' · ')}</MixedText>
            </p>
          )
        )}
        {shownWords.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {shownWords.map((word) => (
              <span key={word.id} lang="zh-Hans" className="rounded-lg bg-sunken px-2 py-0.5 font-zh text-base font-semibold">
                {word.word}
              </span>
            ))}
            {practice.words.length > shownWords.length && (
              <span className="px-1 py-0.5 text-sm text-muted">+{practice.words.length - shownWords.length} từ nữa</span>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void mark()}
        title="Đánh dấu đã xem, không cần nhận xét"
        aria-label={`Đánh dấu đã xem buổi luyện của ${name}`}
        className={buttonClass('ghost', 'icon', 'relative z-10')}
      >
        <CheckCheck />
      </button>
    </li>
  );
}
