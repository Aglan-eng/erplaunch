/**
 * Phase 76.2 — Sidebar nav items are scoped by role.
 *
 * APP_ADMIN sees every primary nav item plus the Settings group.
 * Other roles see only the items that list them in `roles`. The
 * Dashboard + Inbox rows have no `roles` list and are visible to
 * everyone. The Settings group is admin-only.
 *
 * SSR static-markup checks. We seed the usePermissions() query
 * cache for each role and assert which side-nav-link-* testids
 * appear (or don't) in the output.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { SideNav } from '../src/components/SideNav';
import { AuthContext } from '../src/contexts/AuthContext';

function fakeAuth() {
  return {
    user: {
      id: 'u-1',
      firmId: 'f-1',
      email: 't@x.io',
      name: 'Demo',
      role: 'CONSULTANT' as const,
    },
    loading: false,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
  };
}

interface SeedOpts {
  firmRoles?: string[];
  engagementRoles?: string[];
}

function renderWithRoles({ firmRoles = [], engagementRoles = [] }: SeedOpts): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me-permissions', null], {
    firmRoles,
    engagementRoles,
    effective: {},
    assignedModulesByRole: {},
  });
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <SideNav />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

const ALL_ITEM_TESTIDS = [
  'side-nav-link-dashboard',
  'side-nav-link-inbox',
  'side-nav-link-customers',
  'side-nav-link-projects',
  'side-nav-link-tickets',
  'side-nav-link-reports',
];

function visibleItems(html: string): string[] {
  return ALL_ITEM_TESTIDS.filter((tid) => html.includes(`data-testid="${tid}"`));
}

describe('Phase 76.2 — SideNav role-scoped items', () => {
  it('APP_ADMIN sees every primary nav item AND the Settings group', () => {
    const html = renderWithRoles({ firmRoles: ['APP_ADMIN'] });
    expect(visibleItems(html).sort()).toEqual(ALL_ITEM_TESTIDS.sort());
    expect(html).toContain('data-testid="side-nav-link-settings"');
  });

  it('SALES_MANAGER sees Dashboard, Inbox, Customers, Reports — no Projects/Tickets/Settings', () => {
    const html = renderWithRoles({ firmRoles: ['SALES_MANAGER'] });
    expect(visibleItems(html).sort()).toEqual(
      ['side-nav-link-dashboard', 'side-nav-link-inbox', 'side-nav-link-customers', 'side-nav-link-reports'].sort(),
    );
    expect(html).not.toContain('data-testid="side-nav-link-projects"');
    expect(html).not.toContain('data-testid="side-nav-link-tickets"');
    expect(html).not.toContain('data-testid="side-nav-link-settings"');
  });

  it('SUPPORT_LEAD sees Dashboard, Inbox, Tickets — nothing else', () => {
    const html = renderWithRoles({ firmRoles: ['SUPPORT_LEAD'] });
    expect(visibleItems(html).sort()).toEqual(
      ['side-nav-link-dashboard', 'side-nav-link-inbox', 'side-nav-link-tickets'].sort(),
    );
    expect(html).not.toContain('data-testid="side-nav-link-customers"');
    expect(html).not.toContain('data-testid="side-nav-link-projects"');
    expect(html).not.toContain('data-testid="side-nav-link-reports"');
    expect(html).not.toContain('data-testid="side-nav-link-settings"');
  });

  it('INTERNAL_ACCOUNTANT sees Dashboard, Inbox, Reports — nothing else', () => {
    const html = renderWithRoles({ firmRoles: ['INTERNAL_ACCOUNTANT'] });
    expect(visibleItems(html).sort()).toEqual(
      ['side-nav-link-dashboard', 'side-nav-link-inbox', 'side-nav-link-reports'].sort(),
    );
    expect(html).not.toContain('data-testid="side-nav-link-customers"');
    expect(html).not.toContain('data-testid="side-nav-link-projects"');
    expect(html).not.toContain('data-testid="side-nav-link-tickets"');
    expect(html).not.toContain('data-testid="side-nav-link-settings"');
  });

  it('PROJECT_MANAGER engagement-role sees Dashboard, Inbox, Customers, Projects, Reports (PM is on every list except Tickets)', () => {
    // PROJECT_MANAGER is in the allowlists for Customers, Projects,
    // and Reports per Phase 76.2's role map; Dashboard + Inbox are
    // role-less. Tickets is SUPPORT-only, so it stays hidden.
    const html = renderWithRoles({ engagementRoles: ['PROJECT_MANAGER'] });
    expect(visibleItems(html).sort()).toEqual(
      [
        'side-nav-link-dashboard',
        'side-nav-link-inbox',
        'side-nav-link-customers',
        'side-nav-link-projects',
        'side-nav-link-reports',
      ].sort(),
    );
    expect(html).not.toContain('data-testid="side-nav-link-tickets"');
    expect(html).not.toContain('data-testid="side-nav-link-settings"');
  });

  it('CEO sees the full primary nav (Customers/Projects/Tickets/Reports) but not Settings (admin-only)', () => {
    const html = renderWithRoles({ firmRoles: ['CEO'] });
    expect(visibleItems(html).sort()).toEqual(ALL_ITEM_TESTIDS.sort());
    expect(html).not.toContain('data-testid="side-nav-link-settings"');
  });

  it('no roles at all → only the role-less items (Dashboard + Inbox)', () => {
    const html = renderWithRoles({ firmRoles: [], engagementRoles: [] });
    expect(visibleItems(html).sort()).toEqual(
      ['side-nav-link-dashboard', 'side-nav-link-inbox'].sort(),
    );
    expect(html).not.toContain('data-testid="side-nav-link-settings"');
  });
});
