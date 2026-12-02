import { ArrowRight, ChevronRight, Layers, MessageSquare, Mic, Plus, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AssignmentRow } from '../components/AssignmentList';
import { buttonClass, MixedText, PageLoader, panelClass } from '../components/ui';
import { WordCard } from '../components/WordCard';
import { useAccount } from '../db/auth';
import {
  useAssignmentAttempts,
  useAssignments,
  useComments,
  useNewReplies,
  usePractices,
  useTagCounts,
  useWordComments,
  useWords,
} from '../db/hooks';
import type { PracticeLog, Word } from '../db/types';
import { sortForStudent, studentProgress } from '../lib/assignments';
import { cn } from '../lib/cn';
import { groupComments, unreadFor } from '../lib/feedback';
import { useDocumentTitle } from '../lib/hooks';
import { formatDay, formatDuration, formatTime } from '../lib/time';

export function HomePage() {
  useDocumentTitle('');
  const { isTeacher } = useAccount();
  const words = useWords();
  const practices = usePractices();
  const tags = useTagCounts(words);

  if (!words || !practices) return <PageLoader />;

  const spokenSec = practices.reduce((total, p) => total + p.spokenSec, 0);

  return (
    <div className="space-y-8 md:space-y-10">
      {isTeacher && <NewReplies />}
      <NewFeedback practices={practices} words={words} />
      {!isTeacher && <AssignmentsToDo />}
      <section className={cn(panelClass, 'relative overflow-hidden p-6 md:p-10')}>
        <span
          aria-hidden
          lang="zh-Hans"
          className="pointer-events-none absolute -top-6 -right-3 font-zh text-[8rem] leading-none font-semibold text-accent/[0.07] select-none md:text-[12rem]"
        >
          词汇
        </span>
        <p className="relative text-sm font-semibold text-accent-ink">Qinglan Chinese Class</p>
        <h1 className="relative mt-2 text-3xl font-bold tracking-tight md:text-4xl">Kho từ vựng tiếng Trung của bạn</h1>
        <p className="relative mt-3 max-w-prose text-muted">
          Thêm những từ bạn vừa học, rồi ôn lại bằng thẻ ghi nhớ hoặc vận dụng chúng trong thử thách luyện nói có
          bấm giờ.
        </p>
        <div className="relative mt-6 flex flex-wrap gap-3">
          <Link to="/words/new" className={buttonClass('primary', 'lg')}>
            <Plus /> Thêm từ
          </Link>
          {words.length > 0 && (
            <Link to="/words" className={buttonClass('secondary', 'lg')}>
              Xem {words.length} từ
            </Link>
          )}
        </div>
      </section>

      <section aria-label="Tiến độ của bạn" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Từ vựng" value={words.length} />
        <Stat label="Nhãn" value={tags.length} />
        <Stat label="Buổi luyện nói" value={practices.length} />
        <Stat label="Thời gian đã nói" value={formatDuration(spokenSec)} />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <ModeCard
          to="/flashcards"
          icon={Layers}
          zh="词卡"
          title="Thẻ ghi nhớ"
          description="Lật qua tất cả các từ, hoặc chỉ những nhãn bạn chọn, và theo dõi những từ bạn đã thuộc."
        />
        <ModeCard
          to="/speaking"
          icon={Mic}
          zh="口语练习"
          title="Luyện nói"
          description="Bốc vài từ ngẫu nhiên, chuẩn bị bao lâu tùy thích, rồi nói trong thời gian giới hạn."
        />
      </section>

      {words.length > 0 && (
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Mới thêm gần đây</h2>
            <Link to="/words" className="text-sm font-medium text-accent-ink hover:underline">
              Xem tất cả
            </Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {words.slice(0, 6).map((word) => (
              <WordCard key={word.id} word={word} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const SHOWN_FEEDBACK = 3;

/** Teachers only: students' recent replies no teacher has answered yet; nothing when there are none. */
function NewReplies() {
  const replies = useNewReplies();
  if (!replies || replies.length === 0) return null;

  return (
    <section aria-labelledby="new-replies-heading">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="new-replies-heading" className="text-lg font-semibold">
          Trả lời mới từ học viên <span className="font-normal text-muted">({replies.length})</span>
        </h2>
        <Link to="/feedback" className="text-sm font-medium text-accent-ink hover:underline">
          Cần nhận xét
        </Link>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {replies.slice(0, SHOWN_FEEDBACK).map((reply) => (
          <li
            key={`${reply.subject}/${reply.ownerId}/${reply.subjectId}`}
            className="group relative flex items-center gap-3 rounded-2xl border border-accent/30 bg-card p-4 shadow-xs transition hover:border-accent/60"
          >
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
              <MessageSquare className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <Link
                to={reply.to}
                className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
              >
                {reply.studentName} · <MixedText>{reply.label}</MixedText>
              </Link>
              <p className="line-clamp-2 py-0.5 text-sm text-muted">
                <MixedText>{reply.latest.body}</MixedText>
              </p>
              {reply.count > 1 && <p className="text-xs text-muted">{reply.count} trả lời mới</p>}
            </div>
            <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Comments others left on the signed-in account's sessions or words, until they're read. */
function NewFeedback({ practices, words }: { practices: PracticeLog[]; words: Word[] }) {
  const me = useAccount().id;
  const comments = useComments();
  const wordComments = useWordComments();
  if (!comments || !wordComments) return null;
  const items = [...groupComments(unreadFor([...comments, ...wordComments], me)).values()]
    .map((unread) => ({ first: unread[0], latest: unread[unread.length - 1], count: unread.length }))
    .sort((a, b) => b.latest.createdAt - a.latest.createdAt);
  if (items.length === 0) return null;
  const startedAt = new Map(practices.map((p) => [p.id, p.startedAt]));
  const wordById = new Map(words.map((w) => [w.id, w]));

  return (
    <section aria-labelledby="new-feedback-heading">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="new-feedback-heading" className="text-lg font-semibold">
          Nhận xét mới từ giáo viên <span className="font-normal text-muted">({items.length})</span>
        </h2>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {items.slice(0, SHOWN_FEEDBACK).map(({ first, latest, count }) => {
          const onWord = first.subject === 'word';
          const word = onWord ? wordById.get(first.subjectId) : undefined;
          const to = onWord ? `/words/${first.subjectId}` : `/history/${first.subjectId}`;
          const started = startedAt.get(first.subjectId);
          const title = onWord
            ? word
              ? `Từ ${word.word}`
              : 'Một từ của bạn'
            : started === undefined
              ? 'Buổi luyện nói'
              : `Buổi luyện ${formatDay(started).toLowerCase()} lúc ${formatTime(started)}`;
          return (
            <li
              key={`${first.subject}/${first.subjectId}`}
              className="group relative flex items-center gap-3 rounded-2xl border border-accent/30 bg-card p-4 shadow-xs transition hover:border-accent/60"
            >
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
                <MessageSquare className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  to={to}
                  className="font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
                >
                  <MixedText>{title}</MixedText>
                </Link>
                <p className="line-clamp-2 py-0.5 text-sm text-muted">
                  <span className="font-medium text-ink">{latest.authorName}:</span> <MixedText>{latest.body}</MixedText>
                </p>
                {count > 1 && <p className="text-xs text-muted">{count} nhận xét mới</p>}
              </div>
              <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5" />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SHOWN_ASSIGNMENTS = 3;

/** A student's unfinished assignments, soonest due first; nothing once they're all done. */
function AssignmentsToDo() {
  const me = useAccount().id;
  const assignments = useAssignments();
  const attempts = useAssignmentAttempts();
  if (!assignments || !attempts) return null;

  const toDo = sortForStudent(
    assignments
      .filter((a) => a.studentIds.includes(me))
      .map((assignment) => ({ assignment, progress: studentProgress(assignment, attempts, me) })),
  ).filter((i) => i.progress.status !== 'done');
  if (toDo.length === 0) return null;

  return (
    <section aria-labelledby="assignments-heading">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="assignments-heading" className="text-lg font-semibold">
          Bài tập được giao <span className="font-normal text-muted">({toDo.length})</span>
        </h2>
        <Link to="/assignments" className="text-sm font-medium text-accent-ink hover:underline">
          Xem tất cả
        </Link>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {toDo.slice(0, SHOWN_ASSIGNMENTS).map((item) => (
          <AssignmentRow key={item.assignment.id} {...item} />
        ))}
      </ul>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={cn(panelClass, 'rounded-2xl px-4 py-3.5')}>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      <div className="text-sm text-muted">{label}</div>
    </div>
  );
}

interface ModeCardProps {
  to: string;
  icon: LucideIcon;
  zh: string;
  title: string;
  description: string;
}

function ModeCard({ to, icon: Icon, zh, title, description }: ModeCardProps) {
  return (
    <Link
      to={to}
      className={cn(
        panelClass,
        'group flex gap-4 p-5 transition hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-md md:p-6',
      )}
    >
      <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
        <Icon className="size-6" />
      </div>
      <div className="min-w-0 flex-1">
        <p lang="zh-Hans" className="font-zh text-xs font-semibold text-accent-ink">
          {zh}
        </p>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted">{description}</p>
      </div>
      <ArrowRight className="mt-1 size-5 shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-accent-ink" />
    </Link>
  );
}
