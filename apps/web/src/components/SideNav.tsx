/**
 * Phase 68.1 — Always-visible, flex-based sidebar (Edarjy model).
 *
 * Replaces the Phase 55.1 fixed-positioned rail. Goals:
 *
 *  - On `lg` and up the sidebar is an in-flow flex child (`sticky
 *    top-0 h-screen`). Collapsing it just narrows the rail; the
 *    content area reflows automatically because it lives in the
 *    same flex row. No more `pl-64` / `pl-16` content-side mirror
 *    that drifted out of sync on toggle.
 *  - Below `lg` the in-flow aside is `hidden` so it can't overlap.
 *    A slim top bar with a hamburger button replaces it. Tapping
 *    the hamburger slides in a drawer (`fixed inset-y-0 left-0`)
 *    with a translucent overlay behind it. Overlay click, Escape,
 *    or tapping any nav link closes the drawer.
 *
 * Drawer open/close state lives in `<AppShell>` so the trigger in
 * the mobile top bar and the drawer body share a single source of
 * truth. Persistence on localStorage stays for `collapsed`
 * (desktop) and `settingsOpen`; it is *not* used for the drawer.
 */
import React, { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Home,
  Inbox,
  Users,
  Briefcase,
  BarChart3,
  Settings as SettingsIcon,
  LogOut,
  Search,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Palette,
  Plug,
  LifeBuoy,
  Mail,
  Building2,
  UserPlus,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { OnboardingTour } from './guidance/OnboardingTour';
import { AssistantFab } from './assistant/AssistantPanel';
import { cn } from '../lib/utils';

const COLLAPSE_KEY = 'erplaunch.sidenav.collapsed';
const SETTINGS_OPEN_KEY = 'erplaunch.sidenav.settingsOpen';

interface NavItem {
  label: string;
  to: string;
  matchPrefix: string;
  icon: React.ComponentType<{ className?: string }>;
  /**
   * Phase 76.2 — When set, the item only renders for users who hold
   * at least one of these firm- or engagement-level roles.
   * APP_ADMIN bypasses this filter (see canSeeItem in SideNav).
   * Undefined means "visible to everyone".
   */
  roles?: ReadonlyArray<string>;
}

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { label: 'Dashboard', to: '/dashboard', matchPrefix: '/dashboard', icon: Home },
  { label: 'Inbox', to: '/inbox', matchPrefix: '/inbox', icon: Inbox },
  // Phase 75.6 — Customers nav lands on the categorized
  // Leads/Prospects/Customers tabs at /customers. The company-level
  // Accounts page is still reachable at /accounts directly.
  {
    label: 'Customers',
    to: '/customers',
    matchPrefix: '/customers',
    icon: Users,
    roles: ['CEO', 'SALES_MANAGER', 'SALES_REP', 'PROJECT_MANAGER', 'PROJECT_LEAD', 'ACCOUNT_MANAGER'],
  },
  {
    label: 'Projects',
    to: '/projects',
    matchPrefix: '/projects',
    icon: Briefcase,
    roles: ['CEO', 'PROJECT_MANAGER', 'PROJECT_LEAD', 'FUNCTIONAL_CONSULTANT', 'TECHNICAL_CONSULTANT'],
  },
  // Phase 57 — Tickets is operational work, not configuration; promoted
  // from Settings to a standalone top-level item.
  {
    label: 'Tickets',
    to: '/tickets',
    matchPrefix: '/tickets',
    icon: LifeBuoy,
    roles: ['CEO', 'SUPPORT_LEAD', 'SUPPORT_ENGINEER'],
  },
  {
    label: 'Reports',
    to: '/reports',
    matchPrefix: '/reports',
    icon: BarChart3,
    roles: ['CEO', 'SALES_MANAGER', 'PROJECT_MANAGER', 'INTERNAL_ACCOUNTANT'],
  },
];

const SETTINGS_GROUP: ReadonlyArray<{ label: string; to: string; icon: React.ComponentType<{ className?: string }> }> = [
  { label: 'Firm', to: '/settings', icon: Building2 },
  { label: 'Brand Pack', to: '/settings?tab=brand-pack', icon: Palette },
  { label: 'Adaptors', to: '/settings?tab=adaptors', icon: Plug },
  { label: 'Email Domain', to: '/settings?tab=email', icon: Mail },
  { label: 'Team', to: '/settings/team', icon: UserPlus },
];

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(key);
    if (v === null) return fallback;
    return v === '1';
  } catch {
    return fallback;
  }
}
function writeBool(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* no-op */
  }
}

function isItemActive(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

interface SideNavProps {
  /** Drawer-mode? When true, the sidebar renders inside the off-canvas
   *  drawer rather than as the desktop in-flow rail. Collapse is
   *  disabled in drawer mode (the drawer is always full-width when
   *  open). */
  drawer?: boolean;
  /** Drawer-mode close handler — invoked when a nav link is clicked
   *  so the drawer auto-dismisses on navigation. */
  onNavigate?: () => void;
}

export function SideNav({ drawer = false, onNavigate }: SideNavProps = {}) {
  const location = useLocation();
  const { user, logout } = useAuth();
  const { hasRole } = usePermissions();

  // Phase 76.2 — Role-scoped nav. APP_ADMIN sees the full menu.
  // Otherwise, an item without a `roles` list is visible to everyone;
  // an item with one is visible only when the user holds at least one
  // of those roles. Same gate applies to the Settings expandable group.
  const isAdmin = hasRole('APP_ADMIN');
  const canSeeItem = (item: NavItem): boolean =>
    isAdmin || !item.roles || item.roles.length === 0 || hasRole(...item.roles);
  const visibleNavItems = NAV_ITEMS.filter(canSeeItem);
  const canSeeSettings = isAdmin;

  const [collapsed, setCollapsed] = useState(() => readBool(COLLAPSE_KEY, false));
  const [settingsOpen, setSettingsOpen] = useState(() =>
    readBool(SETTINGS_OPEN_KEY, location.pathname.startsWith('/settings')),
  );

  useEffect(() => writeBool(COLLAPSE_KEY, collapsed), [collapsed]);
  useEffect(() => writeBool(SETTINGS_OPEN_KEY, settingsOpen), [settingsOpen]);

  // In drawer mode we ignore the persisted "collapsed" preference —
  // the drawer is always full-width when shown.
  const effectiveCollapsed = drawer ? false : collapsed;

  const isSettingsActive = location.pathname.startsWith('/settings');

  const handleNavigate = (): void => {
    if (drawer && onNavigate) onNavigate();
  };

  return (
    <aside
      data-testid="side-nav"
      data-collapsed={effectiveCollapsed}
      data-drawer={drawer ? 'true' : 'false'}
      className={cn(
        // Phase 75.1 — dark Edarjy chrome.
        'h-screen border-r border-slate-700 bg-slate-800 flex flex-col transition-[width] duration-150',
        // Desktop in-flow: sticky inside the AppShell flex row.
        !drawer && 'sticky top-0 flex-shrink-0',
        effectiveCollapsed ? 'w-16' : 'w-64',
      )}
    >
      {/* ── Brand + collapse ─────────────────────────────────────── */}
      <div className="flex items-center justify-between h-14 px-3 border-b border-slate-700">
        <Link
          to="/dashboard"
          data-testid="side-nav-brand"
          onClick={handleNavigate}
          className="flex items-center gap-2 min-w-0"
        >
          <div className="h-7 w-7 rounded-md bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center flex-shrink-0">
            <span className="text-white text-sm font-bold">E</span>
          </div>
          {!effectiveCollapsed && (
            <span className="text-sm font-semibold text-white truncate">ERPLaunch</span>
          )}
        </Link>
        {!drawer && (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            data-testid="side-nav-collapse-toggle"
            aria-label={effectiveCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="text-slate-400 hover:text-white hover:bg-white/10 rounded p-1 transition-colors"
          >
            <ChevronLeft
              className={cn(
                'h-3.5 w-3.5 transition-transform',
                effectiveCollapsed ? 'rotate-180' : 'rotate-0',
              )}
            />
          </button>
        )}
        {drawer && onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            data-testid="side-nav-drawer-close"
            aria-label="Close menu"
            className="text-slate-400 hover:text-white hover:bg-white/10 rounded p-1 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ── Search ───────────────────────────────────────────────── */}
      {!effectiveCollapsed && (
        <div className="px-3 py-3 border-b border-slate-700">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="search"
              placeholder="Search…"
              disabled
              data-testid="side-nav-search"
              aria-label="Search"
              className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg border border-slate-600 bg-slate-700/50 text-slate-300 placeholder:text-slate-500 cursor-not-allowed"
            />
          </div>
        </div>
      )}

      {/* ── Primary nav ──────────────────────────────────────────── */}
      <nav
        className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5"
        aria-label="Primary"
        data-testid="side-nav-primary"
      >
        {visibleNavItems.map((item) => (
          <SideNavLink
            key={item.to}
            to={item.to}
            label={item.label}
            icon={item.icon}
            active={isItemActive(location.pathname, item.matchPrefix)}
            collapsed={effectiveCollapsed}
            testid={`side-nav-link-${item.label.toLowerCase()}`}
            onNavigate={handleNavigate}
          />
        ))}

        {/* Divider */}
        <div className="my-2 border-t border-slate-700" />

        {/* Phase 76.2 — Settings is admin-only; hide the entire
            expandable group for non-APP_ADMIN users. Divider above
            stays so the spacing between primary nav and the Help /
            Assistant block (when present) remains consistent. */}
        {canSeeSettings && (
        <div>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            data-testid="side-nav-link-settings"
            aria-expanded={settingsOpen}
            className={cn(
              'w-full group relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              isSettingsActive
                ? 'bg-white/10 text-white'
                : 'text-slate-300 hover:bg-white/5 hover:text-white',
            )}
            title={effectiveCollapsed ? 'Settings' : undefined}
          >
            {isSettingsActive && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-teal-400" />
            )}
            <SettingsIcon className="h-4 w-4 flex-shrink-0" />
            {!effectiveCollapsed && (
              <>
                <span className="flex-1 text-left">Settings</span>
                {settingsOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                )}
              </>
            )}
          </button>
          {!effectiveCollapsed && settingsOpen && (
            <div className="mt-1 ml-2 pl-3 border-l border-slate-700 space-y-0.5" data-testid="side-nav-settings-group">
              {SETTINGS_GROUP.map((g) => {
                const active = location.pathname + location.search === g.to;
                const Icon = g.icon;
                return (
                  <Link
                    key={g.to}
                    to={g.to}
                    onClick={handleNavigate}
                    data-testid={`side-nav-settings-${g.label.toLowerCase().replace(/\s+/g, '-')}`}
                    className={cn(
                      'flex items-center gap-2 px-2 py-1 rounded-md text-xs font-medium transition-colors',
                      active
                        ? 'text-white bg-white/10'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white',
                    )}
                  >
                    <Icon className="h-3 w-3 flex-shrink-0" />
                    <span className="truncate">{g.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Phase 75.3 — Help and the AI assistant sidebar entry were
            removed: /help is still reachable by URL, and the floating
            AssistantFab in AppShell is the entry point for the
            assistant on every screen. */}
      </nav>

      {/* ── User card ────────────────────────────────────────────── */}
      <div className="border-t border-slate-700 p-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex-shrink-0 h-8 w-8 rounded-full bg-gradient-to-br from-brand-400 to-brand-600 flex items-center justify-center text-white text-xs font-bold">
            {(user?.name ?? '?').slice(0, 1).toUpperCase()}
          </div>
          {!effectiveCollapsed && (
            <>
              <div className="flex-1 min-w-0" data-testid="side-nav-user">
                <p className="text-xs font-semibold text-white truncate">{user?.name ?? ''}</p>
                <p className="text-[10px] text-slate-400 truncate">{user?.role ?? ''}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                data-testid="side-nav-logout"
                title="Sign out"
                className="text-slate-400 hover:text-rose-400 p-1 rounded transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}

interface SideNavLinkProps {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  collapsed: boolean;
  testid: string;
  onNavigate?: () => void;
}

function SideNavLink({ to, label, icon: Icon, active, collapsed, testid, onNavigate }: SideNavLinkProps) {
  return (
    <Link
      to={to}
      data-testid={testid}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? label : undefined}
      onClick={onNavigate}
      className={cn(
        // Phase 75.1 — roomier rows + dark Edarjy palette.
        'group relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
        active
          ? 'bg-white/10 text-white'
          : 'text-slate-300 hover:bg-white/5 hover:text-white',
      )}
    >
      {active && (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-teal-400" />
      )}
      <Icon className="h-4 w-4 flex-shrink-0" />
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
    </Link>
  );
}

/**
 * Page wrapper — every signed-in page lives inside this. The shell is
 * a flex row: the sidebar is an in-flow flex child on desktop (sticky,
 * full-height), and the content area is `flex-1 min-w-0` so it grows
 * naturally into whatever space the sidebar leaves behind. On narrow
 * viewports the in-flow sidebar collapses to `hidden lg:flex` and a
 * mobile top bar with a hamburger swaps in; the hamburger toggles a
 * drawer that re-renders the same `<SideNav drawer />` content.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [forceTour] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('welcome') === '1'
      : false,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close the drawer on Escape — single source of truth for the
  // off-canvas open state.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <div className="min-h-screen bg-slate-50 flex" data-testid="app-shell">
      <OnboardingTour forceShow={forceTour} />

      {/* ── Desktop in-flow sidebar (lg and up) ──────────────────── */}
      <div className="hidden lg:flex" data-testid="side-nav-desktop">
        <SideNav />
      </div>

      {/* ── Mobile drawer + overlay (below lg) ───────────────────── */}
      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            data-testid="side-nav-overlay"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div
            className="fixed inset-y-0 left-0 z-50 w-64 lg:hidden shadow-xl"
            data-testid="side-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
          >
            <SideNav drawer onNavigate={() => setDrawerOpen(false)} />
          </div>
        </>
      )}

      {/* ── Content column ───────────────────────────────────────── */}
      <div className="flex-1 min-w-0 flex flex-col" data-testid="app-shell-content">
        {/* Mobile top bar — only renders below lg, so it never
            competes with the desktop sidebar. */}
        <div
          className="lg:hidden flex items-center gap-2 h-12 px-3 border-b border-slate-700 bg-slate-800 sticky top-0 z-30"
          data-testid="side-nav-mobile-topbar"
        >
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            data-testid="side-nav-mobile-toggle"
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            className="text-slate-300 hover:text-white hover:bg-white/10 rounded p-1.5 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/dashboard" className="flex items-center gap-2 min-w-0">
            <div className="h-6 w-6 rounded-md bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center flex-shrink-0">
              <span className="text-white text-xs font-bold">E</span>
            </div>
            <span className="text-sm font-semibold text-white truncate">ERPLaunch</span>
          </Link>
        </div>

        {children}
      </div>

      {/* Phase 72 — Floating Assistant button, bottom-right on every
          signed-in screen. Hides itself when the panel is open. */}
      <AssistantFab />
    </div>
  );
}

/**
 * Phase 75.4 — Persistent app frame as a react-router layout route.
 *
 * Before this phase every page wrapped itself in <AppShell>, which
 * meant navigating from /inbox to /customers tore down the entire
 * chrome (sidebar, mobile top bar, FAB) and rebuilt it. The visible
 * flicker on every menu click came from that unmount/remount cycle.
 *
 * AppLayout is the same chrome mounted ONCE inside a parent layout
 * route. Child routes render into <Outlet />, wrapped in a small
 * content-area <Suspense /> so a lazy-loaded page chunk's loader
 * shows only in the content region while the sidebar stays put.
 *
 * AppShell is kept as a thin compatibility wrapper so existing tests
 * + any direct callers continue to work.
 */
function ContentLoader() {
  return (
    <div className="flex-1 flex items-center justify-center py-24">
      <div className="text-center">
        <div className="animate-spin h-7 w-7 border-2 border-brand-600 border-t-transparent rounded-full mx-auto" />
        <p className="text-sm text-slate-400 mt-3">Loading…</p>
      </div>
    </div>
  );
}

export function AppLayout() {
  return (
    <AppShell>
      <Suspense fallback={<ContentLoader />}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
}
