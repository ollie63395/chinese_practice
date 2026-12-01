import { useState } from 'react';
import type { AccountSummary, SchoolClass } from '../db/types';
import { loginLabel } from '../lib/accounts';
import { fold } from '../lib/search';
import { buttonClass, SearchInput } from './ui';

export const checkRowClass = 'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-sunken';
export const checkboxClass = 'size-4 shrink-0 cursor-pointer accent-accent disabled:cursor-default';

interface StudentChecklistProps {
  students: AccountSummary[];
  selected: ReadonlySet<string>;
  onChange: (selected: ReadonlySet<string>) => void;
  /**
   * Students already included another way, e.g. through a chosen class, with why: they show as
   * ticked with the reason, and can't be unticked here.
   */
  covered?: ReadonlyMap<string, string>;
}

/** Students to tick, with a search box and a way to tick everyone who matches. */
export function StudentChecklist({ students, selected, onChange, covered }: StudentChecklistProps) {
  const [query, setQuery] = useState('');
  const q = fold(query.trim());
  const matches = students.filter((s) => !q || fold(s.displayName).includes(q) || fold(loginLabel(s)).includes(q));
  const tickable = matches.filter((s) => !covered?.has(s.id));
  const allSelected = tickable.length > 0 && tickable.every((s) => selected.has(s.id));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  const toggleMatches = () => {
    const next = new Set(selected);
    for (const s of tickable) {
      if (allSelected) next.delete(s.id);
      else next.add(s.id);
    }
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={query} onChange={setQuery} label="Tìm học viên" placeholder="Tên, email hoặc tên đăng nhập" />
        <button type="button" onClick={toggleMatches} disabled={tickable.length === 0} className={buttonClass('secondary', 'sm')}>
          {allSelected ? 'Bỏ chọn' : 'Chọn'} {q ? `${tickable.length} học viên` : 'tất cả'}
        </button>
      </div>
      <ul aria-label="Học viên" className="max-h-80 overflow-y-auto rounded-xl border border-line p-1">
        {matches.map((student) => {
          const why = covered?.get(student.id);
          return (
            <li key={student.id}>
              <label className={checkRowClass}>
                <input
                  type="checkbox"
                  checked={why !== undefined || selected.has(student.id)}
                  disabled={why !== undefined}
                  onChange={() => toggle(student.id)}
                  className={checkboxClass}
                />
                <span className="font-medium">{student.displayName}</span>
                <span className="min-w-0 flex-1 truncate py-0.5 text-sm text-muted">{loginLabel(student)}</span>
                {why && <span className="shrink-0 text-xs text-faint">{why}</span>}
              </label>
            </li>
          );
        })}
        {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">Không có ai khớp với “{query}”.</li>}
      </ul>
    </div>
  );
}

interface ClassChecklistProps {
  classes: SchoolClass[];
  selected: ReadonlySet<string>;
  onChange: (selected: ReadonlySet<string>) => void;
}

/** Classes to tick, each with how many students it has. */
export function ClassChecklist({ classes, selected, onChange }: ClassChecklistProps) {
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  return (
    <ul aria-label="Lớp" className="max-h-60 overflow-y-auto rounded-xl border border-line p-1">
      {classes.map((schoolClass) => (
        <li key={schoolClass.id}>
          <label className={checkRowClass}>
            <input
              type="checkbox"
              checked={selected.has(schoolClass.id)}
              onChange={() => toggle(schoolClass.id)}
              className={checkboxClass}
            />
            <span className="min-w-0 flex-1 truncate font-medium">{schoolClass.name}</span>
            <span className="shrink-0 text-sm text-muted">
              {schoolClass.studentIds.length} học viên{schoolClass.archivedAt !== null && ' · đã lưu trữ'}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
