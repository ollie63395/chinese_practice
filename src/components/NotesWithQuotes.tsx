import { MessageSquare } from 'lucide-react';
import type { FeedbackComment } from '../db/types';
import { cn } from '../lib/cn';
import { noteLines, quoteCounts } from '../lib/feedback';
import { MixedText, panelClass } from './ui';

interface NotesWithQuotesProps {
  notes: string;
  /** The session's comments, to mark the lines they're about. */
  comments: readonly FeedbackComment[];
  /** The line being quoted in a new comment. */
  quote: string | null;
  /** Left out where nobody can comment. */
  onQuote?: (line: string | null) => void;
}

/** A session's notes, line by line: a line can be picked to comment on it. */
export function NotesWithQuotes({ notes, comments, quote, onQuote }: NotesWithQuotesProps) {
  const lines = noteLines(notes);
  const counts = quoteCounts(comments);

  return (
    <section aria-labelledby="notes-heading" className={cn(panelClass, 'mt-6 rounded-2xl p-5')}>
      <h2 id="notes-heading" className="font-semibold">
        Ghi chú
      </h2>
      {onQuote && <p className="mt-0.5 text-xs text-muted">Chọn một dòng để nhận xét riêng về dòng đó.</p>}
      <ol aria-label="Các dòng ghi chú" className="mt-2 space-y-0.5">
        {lines.map((line, i) => {
          const count = counts.get(line) ?? 0;
          const marker = count > 0 && (
            <span className="ml-2 inline-flex items-center gap-0.5 align-middle text-xs font-medium text-accent-ink">
              <MessageSquare className="size-3.5" aria-hidden />
              <span aria-hidden>{count}</span>
              <span className="sr-only">({count} nhận xét)</span>
            </span>
          );
          return (
            // Lines can repeat, so the position is part of the key.
            <li key={`${i}:${line}`}>
              {onQuote ? (
                <button
                  type="button"
                  aria-pressed={quote === line}
                  title="Nhận xét về dòng này"
                  onClick={() => onQuote(quote === line ? null : line)}
                  className={cn(
                    '-mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1 text-left whitespace-pre-wrap text-muted transition',
                    'hover:bg-sunken hover:text-ink aria-pressed:bg-accent-soft aria-pressed:text-ink',
                  )}
                >
                  <MixedText>{line}</MixedText>
                  {marker}
                </button>
              ) : (
                <p className="py-1 whitespace-pre-wrap text-muted">
                  <MixedText>{line}</MixedText>
                  {marker}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
