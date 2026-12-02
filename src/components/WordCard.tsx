import { MessageSquare } from 'lucide-react';
import { Link } from 'react-router';
import type { Word } from '../db/types';
import { cn } from '../lib/cn';
import type { FeedbackCount } from '../lib/feedback';
import { SpeakButton } from './SpeakButton';
import { MixedText, TagChip } from './ui';
import { WordImage } from './WordImage';

interface WordCardProps {
  word: Word;
  /** For a teacher looking at a student's words: no link to the edit page. */
  readOnly?: boolean;
  /** Where the card links, overriding the default edit page (e.g. a teacher's read-only view). */
  to?: string;
  /** Comments on the word, to show a badge. */
  feedback?: FeedbackCount;
  /** While choosing several words: the whole card ticks the word instead of opening it. */
  selection?: { selected: boolean; onToggle: () => void };
}

/** A word in a list. The whole card links to its page, unless it's read-only with no link given. */
export function WordCard({ word, readOnly, to, feedback, selection }: WordCardProps) {
  const link = to ?? (readOnly ? undefined : `/words/${word.id}`);
  const heading = (
    <>
      <span lang="zh-Hans" className="block truncate font-zh text-2xl leading-tight font-semibold">
        {word.word}
      </span>
      {word.reading !== word.word && (
        <span lang="zh-Latn-pinyin" className="block truncate font-pinyin text-sm text-accent-ink">
          {word.reading}
        </span>
      )}
    </>
  );
  return (
    // min-w-0 lets a long phrase truncate instead of widening a single-column grid on phones.
    <li
      className={cn(
        'relative flex min-w-0 gap-4 rounded-2xl border p-4 shadow-xs transition',
        selection?.selected ? 'border-accent bg-accent-soft ring-2 ring-accent/25' : 'border-line bg-card',
        !readOnly && !selection && 'hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-md',
        selection && !selection.selected && 'hover:border-accent/30',
      )}
    >
      <WordImage path={word.imagePath} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
      <div className="min-w-0 flex-1 pr-8">
        {selection ? (
          <label className="block cursor-pointer after:absolute after:inset-0 after:rounded-2xl">
            <input
              type="checkbox"
              checked={selection.selected}
              onChange={selection.onToggle}
              className="absolute top-3 right-3 z-10 size-5 cursor-pointer accent-accent"
            />
            {heading}
          </label>
        ) : link ? (
          <Link
            to={link}
            className="block after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
          >
            {heading}
          </Link>
        ) : (
          heading
        )}
        {/* Padding rather than margin above: the clipped box needs room for stacked marks on capitals (Ấ, Ổ). */}
        <p className="line-clamp-2 pt-1 text-sm text-muted">
          <MixedText>{word.meaning}</MixedText>
        </p>
        {(word.tags.length > 0 || (feedback && feedback.count > 0)) && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {word.tags.map((tag) => (
              <TagChip key={tag} tag={tag} />
            ))}
            {feedback && feedback.count > 0 && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                  feedback.unread > 0 ? 'bg-accent text-on-accent' : 'bg-sunken text-muted',
                )}
              >
                <MessageSquare className="size-3.5" aria-hidden />
                {feedback.unread > 0 ? `${feedback.unread} mới` : feedback.count}
                <span className="sr-only"> nhận xét</span>
              </span>
            )}
          </div>
        )}
      </div>
      {!selection && <SpeakButton text={word.word} className="absolute top-2 right-2 z-10" />}
    </li>
  );
}
