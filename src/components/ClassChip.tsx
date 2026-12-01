import { School, X } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from '../lib/cn';

interface ClassChipProps {
  name: string;
  /** Where the chip leads, if anywhere (not inside something that's already a link). */
  to?: string;
  archived?: boolean;
  /** Shows a button to take the student out of the class. */
  onRemove?: () => void;
  removeLabel?: string;
  className?: string;
}

/** A class's name, small: on a student, an assignment or a session. */
export function ClassChip({ name, to, archived, onRemove, removeLabel, className }: ClassChipProps) {
  const label = (
    <>
      <School className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{name}</span>
    </>
  );
  return (
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-line bg-sunken py-0.5 text-xs font-medium',
        onRemove ? 'pr-0.5 pl-2.5' : 'px-2.5',
        archived ? 'text-faint' : 'text-ink',
        className,
      )}
    >
      {to ? (
        <Link to={to} className="inline-flex min-w-0 items-center gap-1 hover:underline">
          {label}
        </Link>
      ) : (
        label
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ?? `Bỏ ${name}`}
          title={removeLabel}
          className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger"
        >
          <X className="size-3.5" />
        </button>
      )}
    </span>
  );
}
