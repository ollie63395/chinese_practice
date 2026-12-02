import {
  BookOpen,
  ClipboardList,
  DatabaseBackup,
  History,
  Layers,
  LogOut,
  Mic,
  Plus,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { AccountContext, signOut, useSession, type Account } from '../db/auth';
import { useComments, useFeedbackWaiting, useNewReplies, useProfile, useWordComments } from '../db/hooks';
import { cn } from '../lib/cn';
import { unreadFor } from '../lib/feedback';
import { isConfigured, takePasswordResetPending } from '../lib/supabase';
import { SetPasswordScreen } from '../pages/AccountPage';
import { AuthPage } from '../pages/AuthPage';
import { BACKUP_TITLE } from '../pages/BackupPage';
import { ConfirmProvider, ToastProvider } from './feedback';
import { buttonClass, EmptyState, PageLoader } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  isActive: (path: string) => boolean;
}

const NAV: NavItem[] = [
  {
    to: '/words',
    label: 'Từ vựng',
    icon: BookOpen,
    isActive: (p) => p === '/words' || (p.startsWith('/words/') && p !== '/words/new'),
  },
  { to: '/flashcards', label: 'Thẻ ghi nhớ', icon: Layers, isActive: (p) => p.startsWith('/flashcards') },
  { to: '/speaking', label: 'Luyện nói', icon: Mic, isActive: (p) => p.startsWith('/speaking') },
  { to: '/history', label: 'Lịch sử', icon: History, isActive: (p) => p.startsWith('/history') },
];

const ASSIGNMENTS: NavItem = {
  to: '/assignments',
  label: 'Bài tập',
  icon: ClipboardList,
  isActive: (p) => p.startsWith('/assignments'),
};

// Classes and feedback are reached from the students' pages, so they share its place in the menu.
const STUDENTS: NavItem = {
  to: '/students',
  label: 'Học viên',
  icon: Users,
  isActive: (p) => p.startsWith('/students') || p.startsWith('/classes') || p.startsWith('/feedback'),
};

export function Layout() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Shell />
        <ScrollRestoration />
      </ConfirmProvider>
    </ToastProvider>
  );
}

/** The app for whoever is signed in, or the sign-in page. */
function Shell() {
  const session = useSession();
  if (!isConfigured) {
    return (
      <Frame>
        <EmptyState icon={<DatabaseBackup />} title="Chưa kết nối được máy chủ">
          Trang web này được dựng khi chưa có thông tin máy chủ Supabase (VITE_SUPABASE_URL và
          VITE_SUPABASE_PUBLISHABLE_KEY). Hãy thêm chúng vào biến môi trường rồi dựng lại.
        </EmptyState>
      </Frame>
    );
  }
  if (session === undefined) return <Frame>{<PageLoader />}</Frame>;
  if (!session) {
    return (
      <Frame>
        <AuthPage />
      </Frame>
    );
  }
  // Keyed by account, so nothing carries over when someone else signs in on this device.
  return <SignedIn key={session.user.id} userId={session.user.id} />;
}

function SignedIn({ userId }: { userId: string }) {
  const profile = useProfile(userId);
  const [settingPassword, setSettingPassword] = useState(takePasswordResetPending);
  const account = useMemo<Account | null>(
    () => (profile ? { id: userId, profile, isTeacher: profile.role === 'teacher' } : null),
    [userId, profile],
  );

  if (profile === undefined) return <Frame>{<PageLoader />}</Frame>;
  if (!account) {
    return (
      <Frame>
        <EmptyState
          icon={<UserRound />}
          title="Không tìm thấy hồ sơ tài khoản"
          action={
            <button type="button" onClick={() => void signOut()} className={buttonClass('primary')}>
              <LogOut /> Đăng xuất
            </button>
          }
        >
          Tài khoản này chưa có hồ sơ trên máy chủ. Hãy đăng xuất rồi thử lại, hoặc báo cho giáo viên.
        </EmptyState>
      </Frame>
    );
  }

  return (
    <AccountContext value={account}>
      {settingPassword ? (
        <Frame>
          <SetPasswordScreen onDone={() => setSettingPassword(false)} />
        </Frame>
      ) : (
        <AppFrame account={account} />
      )}
    </AccountContext>
  );
}

/** `compact`: only the logo where the header is short of room (phones, and tablets showing the full menu). */
function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-lg font-semibold" aria-label="Trang chủ Qinglan Chinese Class">
      <img src="favicon.svg" alt="" className="size-8 rounded-lg shadow-sm ring-1 ring-line" />
      <span className={cn('text-lg tracking-tight', compact && 'max-sm:hidden md:max-lg:hidden')}>Qinglan Chinese Class</span>
    </Link>
  );
}

/** The page frame without navigation: for signing in, loading, and messages. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line/70">
        <div className="mx-auto flex h-14 max-w-5xl items-center px-4">
          <Brand />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 md:py-12">{children}</main>
    </div>
  );
}

/** A dot on a menu item with something new behind it. */
function NewDot({ className }: { className: string }) {
  return <span aria-hidden className={cn('absolute size-2 rounded-full bg-accent ring-2 ring-card', className)} />;
}

/**
 * The id of what's new behind a menu item, said to screen readers as the item's description
 * (aria-describedby) so its name stays the same.
 */
const alertId = (to: string) => `alert${to.replaceAll('/', '-')}`;

/** The descriptions for the menu items with something new, out of sight. */
function Alerts({ alerts }: { alerts: ReadonlyMap<string, string> }) {
  return (
    <div hidden>
      {[...alerts].map(([to, label]) => (
        <span key={to} id={alertId(to)}>
          {label}
        </span>
      ))}
    </div>
  );
}

function AppFrame({ account }: { account: Account }) {
  const { pathname } = useLocation();
  const nav = account.isTeacher ? [...NAV, ASSIGNMENTS, STUDENTS] : [...NAV, ASSIGNMENTS];
  // Comments on their own sessions and words they haven't read yet, shown on those menu items.
  const comments = useComments(account.id);
  const wordComments = useWordComments(account.id);
  // For teachers: sessions waiting for feedback, and students' new replies, shown on the students item.
  const waiting = useFeedbackWaiting(account.isTeacher);
  const replies = useNewReplies(account.isTeacher);
  const alerts = new Map<string, string>();
  if (comments && unreadFor(comments, account.id).length > 0) alerts.set('/history', 'có nhận xét mới');
  if (wordComments && unreadFor(wordComments, account.id).length > 0) alerts.set('/words', 'có nhận xét mới');
  const forTeacher = (waiting?.length ?? 0) + (replies?.length ?? 0);
  if (forTeacher > 0) {
    const parts = [];
    if (waiting && waiting.length > 0) parts.push(`${waiting.length} buổi cần nhận xét`);
    if (replies && replies.length > 0) parts.push(`${replies.length} trả lời mới`);
    alerts.set('/students', parts.join(', '));
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Brand compact />
          <nav aria-label="Điều hướng chính" className="ml-3 hidden items-center gap-1 md:flex lg:ml-6">
            {nav.map((item) => {
              const active = item.isActive(pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  aria-describedby={alerts.has(item.to) ? alertId(item.to) : undefined}
                  className={cn(
                    'relative rounded-lg px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition lg:px-3',
                    active ? 'bg-card text-ink shadow-xs ring-1 ring-line' : 'text-muted hover:text-ink',
                  )}
                >
                  {item.label}
                  {alerts.has(item.to) && <NewDot className="top-1 right-1" />}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            {/* The phone's bottom bar has no room for these pages, so they live up here. */}
            <Link
              to="/assignments"
              title={ASSIGNMENTS.label}
              aria-label={ASSIGNMENTS.label}
              aria-current={ASSIGNMENTS.isActive(pathname) ? 'page' : undefined}
              className={buttonClass('ghost', 'icon', 'md:hidden')}
            >
              <ClipboardList />
            </Link>
            {account.isTeacher && (
              <Link
                to="/students"
                title="Học viên"
                aria-label="Học viên"
                aria-current={STUDENTS.isActive(pathname) ? 'page' : undefined}
                aria-describedby={alerts.has('/students') ? alertId('/students') : undefined}
                className={buttonClass('ghost', 'icon', 'relative md:hidden')}
              >
                <Users />
                {alerts.has('/students') && <NewDot className="top-1.5 right-1.5" />}
              </Link>
            )}
            <Link
              to="/backup"
              title={BACKUP_TITLE}
              aria-label={BACKUP_TITLE}
              aria-current={pathname === '/backup' ? 'page' : undefined}
              className={buttonClass('ghost', 'icon')}
            >
              <DatabaseBackup />
            </Link>
            <Link
              to="/account"
              title={`Tài khoản: ${account.profile.displayName}`}
              aria-label="Tài khoản"
              aria-current={pathname === '/account' ? 'page' : undefined}
              className={buttonClass('ghost', 'icon')}
            >
              <UserRound />
            </Link>
            {/* On phones the bottom bar has its own add button; on tablets only the + fits beside the menu. */}
            <Link to="/words/new" title="Thêm từ" className={buttonClass('primary', 'sm', 'max-md:hidden')}>
              <Plus /> <span className="max-lg:sr-only">Thêm từ</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pt-10 md:pb-16">
        <Outlet />
      </main>

      <MobileNav pathname={pathname} alerts={alerts} />
      <Alerts alerts={alerts} />
    </div>
  );
}

function MobileNav({ pathname, alerts }: { pathname: string; alerts: ReadonlyMap<string, string> }) {
  const tab = (item: NavItem) => {
    const active = item.isActive(pathname);
    const Icon = item.icon;
    return (
      <Link
        key={item.to}
        to={item.to}
        aria-current={active ? 'page' : undefined}
        aria-describedby={alerts.has(item.to) ? alertId(item.to) : undefined}
        className={cn(
          'flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition',
          active ? 'text-accent-ink' : 'text-muted',
        )}
      >
        <span className="relative px-1">
          <Icon className="size-5" strokeWidth={active ? 2.4 : 2} />
          {alerts.has(item.to) && <NewDot className="-top-0.5 right-0" />}
        </span>
        {item.label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2">
        {NAV.slice(0, 2).map(tab)}
        <Link
          to="/words/new"
          aria-label="Thêm từ"
          aria-current={pathname === '/words/new' ? 'page' : undefined}
          className="mx-auto grid size-12 place-items-center rounded-2xl bg-accent text-on-accent shadow-md shadow-accent/30 transition active:scale-95"
        >
          <Plus className="size-6" />
        </Link>
        {NAV.slice(2).map(tab)}
      </div>
    </nav>
  );
}
