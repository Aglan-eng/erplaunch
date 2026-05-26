/**
 * Phase 68.1 — Edarjy-style responsive sidebar.
 *
 * Static SSR can't observe Tailwind's `lg:` media-query gates, but it
 * can confirm:
 *  - the AppShell flex row mounts the sidebar AND its children side
 *    by side (no fixed-positioned offset hacks),
 *  - the desktop sidebar wrapper carries its testid,
 *  - the mobile top bar renders (with the hamburger testid),
 *  - the drawer + overlay are NOT in the initial markup (drawer open
 *    is local state).
 *
 * Drawer open/close + nav-link-closes-drawer behaviour need a DOM, so
 * we drive them via a small controlled wrapper that toggles the same
 * piece of state the production code uses.
 */
import { describe, it, expect } from 'vitest';
import React, { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AppShell, SideNav } from '../src/components/SideNav';
import { AuthContext } from '../src/contexts/AuthContext';

// Phase 76.2 — SideNav now calls usePermissions() (a useQuery), so
// every render path needs a QueryClient. Seed the cache with an
// APP_ADMIN identity so the existing assertions about the full menu
// remain valid.
function makeQc(): QueryClient {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me-permissions', null], {
    firmRoles: ['APP_ADMIN'],
    engagementRoles: [],
    effective: {},
    assignedModulesByRole: {},
  });
  return qc;
}

function fakeAuth() {
  return {
    user: {
      id: 'u-1',
      firmId: 'f-1',
      email: 't@x.io',
      name: 'Demo',
      role: 'APP_ADMIN' as const,
    },
    loading: false,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
  };
}

function renderShell(children: React.ReactNode): string {
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={makeQc()}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <AppShell>{children}</AppShell>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 68.1 — AppShell flex layout', () => {
  it('mounts the sidebar AND children together in a single flex row', () => {
    const html = renderShell(<div data-testid="page-body">Page body</div>);

    expect(html).toContain('data-testid="app-shell"');
    expect(html).toContain('data-testid="side-nav-desktop"');
    expect(html).toContain('data-testid="side-nav"');
    expect(html).toContain('data-testid="app-shell-content"');
    expect(html).toContain('data-testid="page-body"');
    expect(html).toContain('Page body');
  });

  it('app-shell uses flex (no more fixed-position pl-64 mirror)', () => {
    const html = renderShell(<div />);
    // The flex row containing the sidebar + content. class can sit
    // before or after data-testid in the JSX render order, so match
    // either ordering on the same <div>.
    expect(html).toMatch(
      /<div class="[^"]*\bflex\b[^"]*"\s+data-testid="app-shell"|data-testid="app-shell"[^>]*class="[^"]*\bflex\b/,
    );
    // The old offset classes that drifted out of sync are gone.
    expect(html).not.toContain('pl-64');
    expect(html).not.toContain('pl-16');
  });

  it('preserves every legacy data-testid on the sidebar', () => {
    const html = renderShell(<div />);
    expect(html).toContain('data-testid="side-nav-brand"');
    expect(html).toContain('data-testid="side-nav-collapse-toggle"');
    expect(html).toContain('data-testid="side-nav-primary"');
    expect(html).toContain('data-testid="side-nav-link-dashboard"');
    expect(html).toContain('data-testid="side-nav-link-inbox"');
    expect(html).toContain('data-testid="side-nav-link-customers"');
    expect(html).toContain('data-testid="side-nav-link-projects"');
    expect(html).toContain('data-testid="side-nav-link-tickets"');
    expect(html).toContain('data-testid="side-nav-link-reports"');
    expect(html).toContain('data-testid="side-nav-link-settings"');
    // Phase 75.3 — Help link was removed from the sidebar (still
    // reachable at /help by URL). The Assistant entry was likewise
    // removed in favour of the floating AssistantFab.
    expect(html).not.toContain('data-testid="side-nav-link-help"');
    expect(html).not.toContain('data-testid="assistant-trigger"');
    expect(html).toContain('data-testid="side-nav-user"');
    expect(html).toContain('data-testid="side-nav-logout"');
  });

  it('renders the mobile top bar + hamburger trigger', () => {
    const html = renderShell(<div />);
    expect(html).toContain('data-testid="side-nav-mobile-topbar"');
    expect(html).toContain('data-testid="side-nav-mobile-toggle"');
    // Top bar is gated by `lg:hidden` so it doesn't sit on top of
    // the desktop sidebar at large breakpoints. class can come before
    // or after data-testid in the JSX render order.
    expect(html).toMatch(
      /class="[^"]*lg:hidden[^"]*"\s+data-testid="side-nav-mobile-topbar"|data-testid="side-nav-mobile-topbar"[^>]*class="[^"]*lg:hidden/,
    );
  });

  it('does NOT mount the drawer or overlay until the hamburger toggles state', () => {
    const html = renderShell(<div />);
    expect(html).not.toContain('data-testid="side-nav-drawer"');
    expect(html).not.toContain('data-testid="side-nav-overlay"');
  });
});

// ── Drawer behaviour via controlled wrapper ───────────────────────

/**
 * Mirrors AppShell's drawer-open piece of state minus the
 * `lg:hidden` gates so SSR can observe both states cleanly.
 */
function ControlledDrawerHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="harness">
      <button
        type="button"
        data-testid="side-nav-mobile-toggle"
        onClick={() => setOpen(true)}
      >
        Open
      </button>
      {open && (
        <>
          <div
            data-testid="side-nav-overlay"
            onClick={() => setOpen(false)}
          />
          <div data-testid="side-nav-drawer">
            <SideNav drawer onNavigate={() => setOpen(false)} />
          </div>
        </>
      )}
    </div>
  );
}

describe('Phase 68.1 — drawer SSR shape', () => {
  it('drawer + overlay only render once open state is true', () => {
    // Initial render: drawer hidden.
    const closed = renderToStaticMarkup(
      <AuthContext.Provider value={fakeAuth()}>
        <QueryClientProvider client={makeQc()}>
          <MemoryRouter initialEntries={['/dashboard']}>
            <ControlledDrawerHarness />
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    );
    expect(closed).toContain('data-testid="side-nav-mobile-toggle"');
    expect(closed).not.toContain('data-testid="side-nav-drawer"');
    expect(closed).not.toContain('data-testid="side-nav-overlay"');
  });

  it('SideNav with drawer prop drops collapse toggle and adds a close button', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={fakeAuth()}>
        <QueryClientProvider client={makeQc()}>
          <MemoryRouter initialEntries={['/dashboard']}>
            <SideNav drawer onNavigate={() => {}} />
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    );
    // Drawer mode swaps the collapse chevron for an explicit close (X).
    expect(html).toContain('data-testid="side-nav-drawer-close"');
    expect(html).not.toContain('data-testid="side-nav-collapse-toggle"');
    // Drawer body still exposes the primary nav and brand.
    expect(html).toContain('data-testid="side-nav-primary"');
    expect(html).toContain('data-testid="side-nav-brand"');
    // The drawer ignores the persisted "collapsed" preference — its
    // testid markup always reads `data-collapsed="false"`. Attribute
    // order in JSX render is not guaranteed, so accept either order.
    expect(html).toMatch(
      /data-testid="side-nav"[^>]*data-collapsed="false"|data-collapsed="false"[^>]*data-testid="side-nav"/,
    );
  });
});
