import { MessageSquare, School, Users, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useFeedbackWaiting } from '../db/hooks';
import { cn } from '../lib/cn';

interface Tab {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown as a count beside the label when more than zero. */
  count?: number;
}

/** Teachers only: moves between the pages for looking after students. */
export function TeacherTabs() {
  const { pathname } = useLocation();
  const waiting = useFeedbackWaiting();
  const tabs: Tab[] = [
    { to: '/students', label: 'Học viên', icon: Users },
    { to: '/classes', label: 'Lớp học', icon: School },
    { to: '/feedback', label: 'Cần nhận xét', icon: MessageSquare, count: waiting?.length },
  ];
  return (
    <nav aria-label="Quản lý học viên" className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {tabs.map(({ to, label, icon: Icon, count }) => {
        const active = pathname === to || pathname.startsWith(`${to}/`);
        return (
          <Link
            key={to}
            to={to}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition',
              active ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
            {count !== undefined && count > 0 && (
              <span className="rounded-full bg-accent px-1.5 py-px text-xs font-semibold text-on-accent tabular-nums">
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
