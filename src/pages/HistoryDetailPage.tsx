import { CheckCheck, Mic, SearchX, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useConfirm, useToast } from '../components/feedback';
import { FeedbackThread } from '../components/FeedbackThread';
import { NotesWithQuotes } from '../components/NotesWithQuotes';
import { PracticeWordList } from '../components/PracticeWordList';
import { buttonClass, EmptyState, PageHeader, PageLoader, panelClass } from '../components/ui';
import { useAccount } from '../db/auth';
import { markCommentsSeen, markReviewed, unmarkReviewed } from '../db/feedback';
import { useComments, usePractice, useProfile, useReviews, useWords } from '../db/hooks';
import { deletePractice } from '../db/practices';
import type { PracticeComment, PracticeLog, PracticeReview } from '../db/types';
import { cn } from '../lib/cn';
import { needsFeedback, unreadFor } from '../lib/feedback';
import { useDocumentTitle } from '../lib/hooks';
import { formatClock, formatDay, formatTime } from '../lib/time';
import type { ReplayState } from './speaking/SpeakingPage';

const NO_COMMENTS: PracticeComment[] = [];

/**
 * One practice session: the signed-in account's own, or (for a teacher) a student's, read-only
 * except for the comments under it.
 */
export function HistoryDetailPage() {
  useDocumentTitle('Buổi luyện tập');
  const { id = '', studentId } = useParams();
  const { id: me, isTeacher } = useAccount();
  const owner = studentId ?? me;
  const readOnly = owner !== me;
  const backTo = readOnly ? `/students/${owner}?tab=history` : '/history';
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const log = usePractice(owner, id);
  // The words as they are now, for their pictures and for practising them again.
  const words = useWords(owner);
  const ownerProfile = useProfile(owner);
  const allComments = useComments(owner);
  const comments = allComments?.filter((c) => c.practiceId === id);
  const reviews = useReviews(isTeacher ? owner : null);
  const [quote, setQuote] = useState<string | null>(null);
  const fresh = useFreshComments(comments, me, !readOnly && log ? log.id : null);

  if (log === undefined) return <PageLoader />;
  if (log === null) {
    return (
      <EmptyState
        icon={<SearchX />}
        title="Không tìm thấy buổi luyện tập"
        action={
          <Link to={backTo} className={buttonClass('secondary')}>
            Quay lại lịch sử
          </Link>
        }
      >
        Có thể buổi này đã bị xóa.
      </EmptyState>
    );
  }

  const practisedIds = new Set(log.words.map((w) => w.id));
  const stillThere = (words ?? []).filter((w) => practisedIds.has(w.id));
  const imagePaths = new Map(stillThere.flatMap((w) => (w.imagePath ? [[w.id, w.imagePath] as const] : [])));
  const usedCount = log.words.filter((w) => w.used).length;

  const practiceAgain = () => {
    if (stillThere.length === 0) {
      toast('Không còn từ nào trong số này ở kho từ vựng.');
      return;
    }
    const missing = log.words.length - stillThere.length;
    if (missing > 0) toast(`${missing} từ trong số này đã bị xóa nên sẽ được bỏ qua.`);
    const state: ReplayState = {
      wordIds: log.words.map((w) => w.id).filter((wordId) => stillThere.some((w) => w.id === wordId)),
      timeLimitSec: log.timeLimitSec,
      notes: log.notes,
    };
    void navigate('/speaking', { state });
  };

  const remove = async () => {
    const commentCount = comments?.length ?? 0;
    const ok = await confirm({
      title: 'Xóa buổi luyện tập này?',
      message:
        commentCount > 0
          ? `Buổi này và ${commentCount} nhận xét của nó sẽ bị xóa khỏi lịch sử. Từ vựng của bạn không bị ảnh hưởng.`
          : 'Buổi này sẽ bị xóa khỏi lịch sử. Từ vựng của bạn không bị ảnh hưởng.',
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (!ok) return;
    try {
      await deletePractice(log.id);
    } catch (err) {
      toast(err instanceof Error ? `Không xóa được: ${err.message}` : 'Không xóa được buổi luyện tập.');
      return;
    }
    toast('Đã xóa buổi luyện tập');
    void navigate('/history', { replace: true });
  };

  return (
    <>
      <PageHeader
        back={{ to: backTo, label: 'Lịch sử' }}
        zh="练习记录"
        title={`${formatDay(log.startedAt)} lúc ${formatTime(log.startedAt)}`}
        description={readOnly && ownerProfile ? `Buổi luyện nói của ${ownerProfile.displayName}.` : undefined}
      />

      <dl className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Thời gian nói" value={formatClock(log.spokenSec)} />
        <Stat label="Giới hạn thời gian" value={formatClock(log.timeLimitSec)} />
        <Stat label="Số từ" value={log.words.length} />
        <Stat
          label={usedCount > 0 ? 'Từ đã dùng' : 'Kết thúc'}
          value={usedCount > 0 ? `${usedCount}/${log.words.length}` : log.endedEarly ? 'Sớm' : 'Đúng giờ'}
        />
      </dl>

      <section aria-labelledby="words-heading">
        <h2 id="words-heading" className="mb-3 font-semibold">
          Các từ đã luyện
        </h2>
        <PracticeWordList words={log.words} showUsed={usedCount > 0} imagePaths={imagePaths} />
      </section>

      {log.notes.trim() && (
        <NotesWithQuotes
          notes={log.notes}
          comments={comments ?? NO_COMMENTS}
          quote={quote}
          onQuote={isTeacher || !readOnly ? setQuote : undefined}
        />
      )}

      <FeedbackThread
        ownerId={owner}
        practiceId={log.id}
        comments={comments}
        quote={quote}
        onQuoteChange={setQuote}
        fresh={fresh}
      />

      {isTeacher && readOnly && comments && reviews && (
        <ReviewStatus log={log} owner={owner} comments={comments} review={reviews.find((r) => r.practiceId === log.id)} />
      )}

      {!readOnly && (
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={practiceAgain} className={buttonClass('primary', 'lg')}>
            <Mic /> Luyện lại các từ này
          </button>
          <button type="button" onClick={() => void remove()} className={buttonClass('danger', 'lg')}>
            <Trash2 /> Xóa buổi luyện tập
          </button>
        </div>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={cn(panelClass, 'rounded-2xl px-4 py-3')}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * For the session's owner (`practiceId` is null for anyone else): the comments they hadn't read
 * when they opened it, to show as new. They're marked as read straight away, so the alerts
 * elsewhere go, while the marks here stay until the page is left.
 */
function useFreshComments(
  comments: readonly PracticeComment[] | undefined,
  me: string,
  practiceId: string | null,
): ReadonlySet<string> {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const unread = practiceId && comments ? unreadFor(comments, me) : [];
  const unseen = unread.filter((c) => !fresh.has(c.id));
  if (unseen.length > 0) setFresh(new Set([...fresh, ...unseen.map((c) => c.id)]));
  const unreadKey = unread.map((c) => c.id).join(',');
  useEffect(() => {
    // If it fails, they're still unread and it's tried again next time.
    if (practiceId && unreadKey) markCommentsSeen(practiceId).catch(() => undefined);
  }, [practiceId, unreadKey]);
  return fresh;
}

interface ReviewStatusProps {
  log: PracticeLog;
  owner: string;
  comments: readonly PracticeComment[];
  review: PracticeReview | undefined;
}

/** Teachers only: marks a student's session as needing no feedback, or undoes that. */
function ReviewStatus({ log, owner, comments, review }: ReviewStatusProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const waiting = needsFeedback({ ownerId: owner, notes: log.notes }, comments, review);
  const lastTeacherComment = Math.max(-Infinity, ...comments.filter((c) => c.byTeacher).map((c) => c.createdAt));
  const markedLast = !waiting && review !== undefined && review.reviewedAt >= lastTeacherComment;
  if (!waiting && !markedLast) return null;

  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await action();
      toast(done);
    } catch (err) {
      toast(err instanceof Error ? `Không lưu được: ${err.message}` : 'Không lưu được.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
      {waiting ? (
        <>
          <span>Buổi này không cần nhận xét?</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => markReviewed(owner, log.id), 'Đã đánh dấu đã xem')}
            className={buttonClass('secondary', 'sm')}
          >
            <CheckCheck /> Đánh dấu đã xem
          </button>
        </>
      ) : (
        <>
          <span className="inline-flex items-center gap-1.5">
            <CheckCheck className="size-4 text-good" aria-hidden /> Đã đánh dấu đã xem
            {review && ` ${formatDay(review.reviewedAt).toLowerCase()} lúc ${formatTime(review.reviewedAt)}`}.
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => unmarkReviewed(owner, log.id), 'Đã bỏ đánh dấu')}
            className={buttonClass('ghost', 'sm')}
          >
            <Undo2 /> Bỏ đánh dấu
          </button>
        </>
      )}
    </div>
  );
}
