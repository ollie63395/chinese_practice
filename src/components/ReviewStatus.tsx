import { CheckCheck, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { markReviewed, unmarkReviewed } from '../db/feedback';
import type { CommentSubject, FeedbackComment, FeedbackReview } from '../db/types';
import { formatDay, formatTime } from '../lib/time';
import { useToast } from './feedback';
import { buttonClass } from './ui';

interface ReviewStatusProps {
  subject: CommentSubject;
  ownerId: string;
  id: string;
  /** The thread's comments, to tell whether it's been looked at since the last teacher message. */
  comments: readonly FeedbackComment[];
  review: FeedbackReview | undefined;
  /** Whether it waits for a teacher (a student wrote something unanswered, or notes never seen). */
  waiting: boolean;
}

/**
 * Teachers only: marks a student's session or word as needing nothing more, or undoes that. Shows
 * only while it waits for a teacher, or just after being marked (so the mark can be undone).
 */
export function ReviewStatus({ subject, ownerId, id, comments, review, waiting }: ReviewStatusProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const noun = subject === 'word' ? 'Từ này' : 'Buổi này';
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
          <span>{noun} không cần nhận xét thêm?</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => markReviewed(subject, ownerId, id), 'Đã đánh dấu đã xem')}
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
            onClick={() => void run(() => unmarkReviewed(subject, ownerId, id), 'Đã bỏ đánh dấu')}
            className={buttonClass('ghost', 'sm')}
          >
            <Undo2 /> Bỏ đánh dấu
          </button>
        </>
      )}
    </div>
  );
}
