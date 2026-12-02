import { MessageSquare, Quote, Send, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAccount } from '../db/auth';
import { addComment, deleteComment, type CommentTarget } from '../db/feedback';
import type { FeedbackComment } from '../db/types';
import { cn } from '../lib/cn';
import { formatDay, formatTime } from '../lib/time';
import { useConfirm, useToast } from './feedback';
import { buttonClass, ErrorNotice, inputClass, MixedText, panelClass } from './ui';

/** What each kind of thread is about, for the box's wording. */
const NOUN: Record<CommentTarget['subject'], string> = { practice: 'bài nói', word: 'từ này' };

interface FeedbackThreadProps {
  /** The session or word the thread is on. */
  target: CommentTarget;
  /** The comments on it, oldest first; `undefined` while loading. */
  comments: readonly FeedbackComment[] | undefined;
  /** The line of the notes the new comment is about (sessions only). */
  quote: string | null;
  onQuoteChange: (quote: string | null) => void;
  /** Comments to mark as new: those the owner hadn't read when they opened it. */
  fresh?: ReadonlySet<string>;
}

/** The comments under a practice session or a word, and a box to add one. */
export function FeedbackThread({ target, comments, quote, onQuoteChange, fresh }: FeedbackThreadProps) {
  const { id: me, isTeacher } = useAccount();
  const isOwner = me === target.ownerId;
  const canComment = isOwner || isTeacher;
  const noun = NOUN[target.subject];

  return (
    <section aria-labelledby="feedback-heading" className={cn(panelClass, 'mt-6 rounded-2xl p-5')}>
      <h2 id="feedback-heading" className="flex items-center gap-2 font-semibold">
        <MessageSquare className="size-4 text-accent-ink" aria-hidden />
        Nhận xét {comments && comments.length > 0 && <span className="font-normal text-muted">({comments.length})</span>}
      </h2>

      {!comments ? (
        <p role="status" className="mt-2 animate-fade-in-late text-sm text-faint">
          Đang tải…
        </p>
      ) : comments.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          {isOwner
            ? `Giáo viên chưa nhận xét ${noun}. Bạn có thể hỏi giáo viên ở đây, chẳng hạn một điều bạn chưa chắc.`
            : 'Chưa có nhận xét nào.'}
        </p>
      ) : (
        <ol aria-label="Các nhận xét" className="mt-3 space-y-3">
          {comments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} mine={comment.authorId === me} fresh={fresh?.has(comment.id)} />
          ))}
        </ol>
      )}

      {canComment && (
        <CommentForm
          target={target}
          quote={quote}
          onQuoteChange={onQuoteChange}
          placeholder={
            isOwner
              ? isTeacher
                ? `Ghi chú thêm về ${noun}…`
                : `Trả lời giáo viên, hoặc hỏi về ${noun}…`
              : target.subject === 'word'
                ? 'Nhận xét về từ này của học viên…'
                : 'Nhận xét về ghi chú hoặc bài nói của học viên…'
          }
          submitLabel={isOwner ? 'Gửi' : 'Gửi nhận xét'}
        />
      )}
    </section>
  );
}

function CommentItem({ comment, mine, fresh }: { comment: FeedbackComment; mine: boolean; fresh?: boolean }) {
  const confirm = useConfirm();
  const toast = useToast();

  const remove = async () => {
    const ok = await confirm({
      title: 'Xóa nhận xét này?',
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteComment(comment);
      toast('Đã xóa nhận xét');
    } catch (err) {
      toast(err instanceof Error ? `Không xóa được: ${err.message}` : 'Không xóa được nhận xét.');
    }
  };

  return (
    <li
      className={cn(
        'rounded-2xl border px-4 py-3',
        comment.byTeacher ? 'border-accent/25 bg-accent-soft/40' : 'border-line bg-card',
        fresh && 'ring-2 ring-accent/30',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className="font-semibold">{mine ? 'Bạn' : comment.authorName || 'Tài khoản đã xóa'}</span>
        {comment.byTeacher && (
          <span className="rounded-full bg-ai-soft px-2 py-px text-xs font-medium text-ai">Giáo viên</span>
        )}
        <span className="text-muted">
          {formatDay(comment.createdAt)} lúc {formatTime(comment.createdAt)}
        </span>
        {fresh && <span className="rounded-full bg-accent px-2 py-px text-xs font-semibold text-on-accent">Mới</span>}
        {mine && (
          <button
            type="button"
            onClick={() => void remove()}
            title="Xóa nhận xét"
            aria-label="Xóa nhận xét của bạn"
            className={buttonClass('ghost-danger', 'icon', 'ml-auto -my-2 -mr-2')}
          >
            <Trash2 />
          </button>
        )}
      </div>
      {comment.quote && (
        <blockquote className="mt-2 flex gap-2 border-l-2 border-accent/40 pl-3 text-sm text-muted">
          <Quote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="whitespace-pre-wrap">
            <MixedText>{comment.quote}</MixedText>
          </span>
        </blockquote>
      )}
      <p className="mt-1.5 whitespace-pre-wrap">
        <MixedText>{comment.body}</MixedText>
      </p>
    </li>
  );
}

interface CommentFormProps {
  target: CommentTarget;
  quote: string | null;
  onQuoteChange: (quote: string | null) => void;
  placeholder: string;
  submitLabel: string;
}

function CommentForm({ target, quote, onQuoteChange, placeholder, submitLabel }: CommentFormProps) {
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  // Picking a line to quote is the start of writing about it.
  useEffect(() => {
    if (quote) input.current?.focus({ preventScroll: false });
  }, [quote]);

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    const text = body.trim();
    if (!text) {
      setProblem('Hãy viết nhận xét trước khi gửi.');
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      await addComment(target, text, quote);
      setBody('');
      setProblem(null);
      onQuoteChange(null);
    } catch (err) {
      setProblem(err instanceof Error ? `Không gửi được: ${err.message}` : 'Không gửi được nhận xét.');
    } finally {
      setSending(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void send(event)} className="mt-4 space-y-2">
      {quote && (
        <div className="flex items-start gap-2 rounded-xl bg-sunken px-3 py-2 text-sm">
          <Quote className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
          <p className="min-w-0 flex-1 text-muted">
            Về dòng: <MixedText>{`“${quote}”`}</MixedText>
          </p>
          <button
            type="button"
            onClick={() => onQuoteChange(null)}
            aria-label="Bỏ trích dẫn"
            title="Bỏ trích dẫn"
            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition hover:bg-card hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      <label htmlFor="comment-body" className="sr-only">
        Nhận xét mới
      </label>
      <textarea
        id="comment-body"
        ref={input}
        rows={3}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void send();
        }}
        maxLength={5000}
        placeholder={placeholder}
        className={cn(inputClass, 'resize-y')}
      />
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
      <button type="submit" disabled={sending} className={buttonClass('primary')}>
        <Send /> {submitLabel}
      </button>
    </form>
  );
}
