/**
 * Phase 55.1 — Sidebar navigation tests (SSR).
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { SideNav } from '../src/components/SideNav';
import { AuthContext } from '../src/contexts/AuthContext';

function fakeAuth(role = 'APP_ADMIN') {
  return {
    user: { id: 'u-1', firmId: 'f-1', email: 't@x.io', name: 'Demo User', role },
    loading: false,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
  };
}

function render(initialEntry = '/dashboard', role = 'APP_ADMIN'): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Phase 76.2 — SideNav now filters NAV_ITEMS by role via
  // usePermissions(). Seed the permissions query so the existing
  // "renders every primary nav link" assertion stays meaningful
  // for an APP_ADMIN test user.
  qc.setQueryData(['me-permissions', null], {
    firmRoles: [role],
    engagementRoles: [],
    effective: {},
    assignedModulesByRole: {},
  });
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth(role)}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <SideNav />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('SideNav — primary navigation', () => {
  it('renders every primary nav link with stable test ids', () => {
    const html = render();
    // Phase 57 — tickets is now a top-level item alongside projects.
    // Phase 75.3 — 'help' was removed from the sidebar; route stays.
    for (const id of ['dashboard', 'inbox', 'customers', 'projects', 'tickets', 'reports']) {
      expect(html).toContain(`data-testid="side-nav-link-${id}"`);
    }
    expect(html).not.toContain('data-testid="side-nav-link-help"');
  });

  it('Tickets link points at /tickets (top-level, not Settings)', () => {
    const html = render('/tickets');
    // The link exists and is active on the /tickets route.
    expect(html).toMatch(
      /<a[^>]*data-testid="side-nav-link-tickets"[^>]*aria-current="page"/,
    );
    expect(html).toContain('href="/tickets"');
  });

  it('renders the brand + search + user card + collapse toggle', () => {
    const html = render();
    expect(html).toContain('data-testid="side-nav-brand"');
    expect(html).toContain('data-testid="side-nav-search"');
    expect(html).toContain('data-testid="side-nav-user"');
    expect(html).toContain('data-testid="side-nav-collapse-toggle"');
    expect(html).toContain('data-testid="side-nav-logout"');
  });

  it('marks the active route via aria-current=page', () => {
    // Phase 75.6 — Customers nav lands on /customers (the
    // categorized Leads / Prospects / Customers tabs). Accounts is
    // still reachable directly at /accounts.
    const html = render('/customers');
    expect(html).toMatch(
      /<a[^>]*data-testid="side-nav-link-customers"[^>]*aria-current="page"/,
    );
  });
});

describe('SideNav — Settings expandable group', () => {
  it('expands to surface the 5 settings sub-tabs (tickets removed in Phase 57)', () => {
    const html = render('/settings');
    expect(html).toContain('data-testid="side-nav-settings-group"');
    // Tickets is no longer in the Settings group.
    for (const sub of ['firm', 'brand-pack', 'adaptors', 'email-domain', 'team']) {
      expect(html).toContain(`data-testid="side-nav-settings-${sub}"`);
    }
    expect(html).not.toContain('data-testid="side-nav-settings-tickets"');
  });

  it('chevron-toggles the settings group (aria-expanded reflects state)', () => {
    const html = render('/settings');
    // On /settings the group auto-opens (path-derived default).
    expect(html).toMatch(
      /<button[^>]*data-testid="side-nav-link-settings"[^>]*aria-expanded="true"/,
    );
  });
});
