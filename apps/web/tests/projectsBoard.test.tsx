/**
 * Phase 71.1 — Projects board (search, stage filter, list↔kanban,
 * URL-persisted state, delivery-stage scoping).
 *
 * SSR-only — the same pattern as customerDetailPage / dashboardPage
 * tests. We seed the query cache against the page's queryKey so the
 * static render lands in the success branch.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ProjectsPage } from '../src/pages/ProjectsPage';
import { AuthContext } from '../src/contexts/AuthContext';
import type { CustomerStage, CustomerSummary } from '../src/lib/api';

const DELIVERY_STAGES: CustomerStage[] = [
  'DISCOVERY',
  'SCOPING',
  'BUILD',
  'UAT',
  'GOLIVE',
  'HYPERCARE',
];

function fakeAuth() {
  return {
    user: { id: 'u-1', firmId: 'f-1', email: 't@x.io', name: 'Demo', role: 'APP_ADMIN' as const },
    loading: false,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
  };
}

function makeCustomer(over: Partial<CustomerSummary>): CustomerSummary {
  return {
    id: 'c-x',
    name: 'Customer',
    currentStage: 'BUILD',
    primaryOwnerName: 'PM',
    primaryOwnerId: 'u-pm',
    healthScore: 70,
    healthBand: 'green',
    renewalCount: 0,
    lastActivityAt: null,
    arr: null,
    ...over,
  } as CustomerSummary;
}

interface RenderOpts {
  customers?: CustomerSummary[];
  effectiveStages?: CustomerStage[];
  sortField?: string;
  sortOrder?: string;
  debouncedSearch?: string;
  entry?: string;
}

function render({
  customers = [makeCustomer({ id: 'c-1', name: 'Acme', currentStage: 'BUILD' })],
  effectiveStages = DELIVERY_STAGES,
  sortField = 'name',
  sortOrder = 'asc',
  debouncedSearch = '',
  entry = '/projects',
}: RenderOpts = {}): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(
    ['projects', { effectiveStages, sortField, sortOrder, debouncedSearch }],
    { customers },
  );
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="*" element={<ProjectsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 71.1 — ProjectsPage controls', () => {
  it('renders search input, view-toggle buttons, and the six delivery-stage chips', () => {
    const html = render();
    expect(html).toContain('data-testid="projects-search-input"');
    expect(html).toContain('data-testid="projects-view-toggle-list"');
    expect(html).toContain('data-testid="projects-view-toggle-kanban"');
    for (const stage of DELIVERY_STAGES) {
      expect(html).toContain(`data-testid="projects-stage-chip-${stage}"`);
    }
    // Sales/terminal stages must NEVER appear as chips on the board.
    expect(html).not.toContain('data-testid="projects-stage-chip-LEAD"');
    expect(html).not.toContain('data-testid="projects-stage-chip-WON"');
    expect(html).not.toContain('data-testid="projects-stage-chip-LIVE_SLA"');
    expect(html).not.toContain('data-testid="projects-stage-chip-CHURNED"');
  });

  it('seeds the search input from ?search= in the URL', () => {
    const html = render({ entry: '/projects?search=acme', debouncedSearch: 'acme' });
    // Search lands in the input value attribute.
    expect(html).toMatch(/value="acme"/);
  });

  it('row click-through points at /customers/:id?tab=implementation', () => {
    const html = render();
    expect(html).toContain('href="/customers/c-1?tab=implementation"');
  });

  it('switches to the kanban view when ?view=kanban', () => {
    const html = render({ entry: '/projects?view=kanban' });
    expect(html).toContain('data-testid="customers-kanban-view"');
    expect(html).not.toContain('data-testid="customers-list-view"');
  });

  it('kanban renders only delivery-stage columns and never sales/terminal ones', () => {
    const html = render({ entry: '/projects?view=kanban' });
    for (const stage of DELIVERY_STAGES) {
      expect(html).toContain(`data-testid="kanban-column-${stage}"`);
    }
    // No Lead, Won, Live SLA, Renewed, Lost, Churned columns.
    expect(html).not.toContain('data-testid="kanban-column-LEAD"');
    expect(html).not.toContain('data-testid="kanban-column-WON"');
    expect(html).not.toContain('data-testid="kanban-column-LIVE_SLA"');
    expect(html).not.toContain('data-testid="kanban-column-RENEWED"');
    expect(html).not.toContain('data-testid="kanban-column-LOST"');
    expect(html).not.toContain('data-testid="kanban-column-CHURNED"');
  });

  it('respects a single-stage filter in the URL — only that stage in effectiveStages', () => {
    // When the URL says ?stage=BUILD the page narrows the API call
    // to ['BUILD']. Seeding under that key proves the wire-up.
    const html = render({
      entry: '/projects?stage=BUILD',
      effectiveStages: ['BUILD'],
      customers: [makeCustomer({ id: 'c-99', name: 'Build Only', currentStage: 'BUILD' })],
    });
    expect(html).toContain('data-testid="customers-list-row-c-99"');
  });

  it('filters out non-delivery customers defensively, even if the API leaks one through', () => {
    const html = render({
      customers: [
        makeCustomer({ id: 'c-a', name: 'Real Build', currentStage: 'BUILD' }),
        makeCustomer({ id: 'c-b', name: 'Leaked Lead', currentStage: 'LEAD' }),
        makeCustomer({ id: 'c-c', name: 'Leaked Churned', currentStage: 'CHURNED' }),
      ],
    });
    expect(html).toContain('data-testid="customers-list-row-c-a"');
    expect(html).not.toContain('data-testid="customers-list-row-c-b"');
    expect(html).not.toContain('data-testid="customers-list-row-c-c"');
  });

  it('honours ?sort=health&order=desc — passes through to the list view', () => {
    const html = render({
      entry: '/projects?sort=health&order=desc',
      sortField: 'health',
      sortOrder: 'desc',
    });
    expect(html).toContain('data-testid="customers-list-view"');
    // The list-view sort header carries an indicator the page reads
    // from the URL — testid hook confirmed.
    expect(html).toContain('data-testid="customers-list-sort-health"');
  });

  it('renders the empty state with a clear-filters hint when filters are active and no rows match', () => {
    const html = render({
      entry: '/projects?stage=BUILD&search=zzz',
      effectiveStages: ['BUILD'],
      debouncedSearch: 'zzz',
      customers: [],
    });
    expect(html).toContain('data-testid="projects-empty"');
    expect(html).toContain('Try clearing filters');
    expect(html).toContain('data-testid="projects-clear-filters"');
  });
});
