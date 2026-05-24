/**
 * Phase 75.6 — Lead / Prospect / Customer tabs on CustomersPage.
 *
 * SSR-only. We seed the query cache against the key the page builds
 * for each ?group= variant so the static render lands in the
 * success branch.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CustomersPage } from '../src/pages/CustomersPage';
import { AuthContext } from '../src/contexts/AuthContext';
import type { CustomerStage, CustomerSummary } from '../src/lib/api';

function fakeAuth() {
  return {
    user: {
      id: 'u-1',
      firmId: 'f-1',
      email: 'demo@example.com',
      name: 'Demo User',
      role: 'APP_ADMIN' as const,
    },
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

const LEAD_STAGES: CustomerStage[] = ['LEAD', 'QUALIFIED'];
const PROSPECT_STAGES: CustomerStage[] = ['PROPOSAL', 'NEGOTIATION'];
const CUSTOMER_STAGES: CustomerStage[] = [
  'WON',
  'DISCOVERY',
  'SCOPING',
  'BUILD',
  'UAT',
  'GOLIVE',
  'HYPERCARE',
  'LIVE_SLA',
  'RENEWAL_DUE',
  'RENEWED',
];

interface RenderOpts {
  initialPath?: string;
  customers?: CustomerSummary[];
  /** Whatever the page will compute for `effectiveStages` against
   *  this URL state. */
  effectiveStages?: CustomerStage[];
  group?: 'all' | 'lead' | 'prospect' | 'customer';
}

function render({
  initialPath = '/customers',
  customers = [],
  effectiveStages = [],
  group = 'all',
}: RenderOpts = {}): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(
    [
      'customers',
      {
        effectiveStages,
        healthBands: [],
        sortField: 'name',
        sortOrder: 'asc',
        debouncedSearch: '',
        showArchived: false,
        group,
      },
    ],
    { customers },
  );
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[initialPath]}>
          <CustomersPage />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 75.6 — CustomersPage group tabs', () => {
  it('renders the four tabs with stable testids', () => {
    const html = render();
    for (const id of ['all', 'lead', 'prospect', 'customer']) {
      expect(html).toContain(`data-testid="customers-group-tab-${id}"`);
    }
  });

  it('default group is "all" — tab carries aria-selected=true', () => {
    const html = render();
    expect(html).toMatch(
      /data-testid="customers-group-tab-all"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-testid="customers-group-tab-all"/,
    );
  });

  it('?group=lead activates the Leads tab and scopes chip row to LEAD + QUALIFIED', () => {
    const html = render({
      initialPath: '/customers?group=lead',
      group: 'lead',
      effectiveStages: LEAD_STAGES,
    });
    expect(html).toMatch(
      /data-testid="customers-group-tab-lead"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-testid="customers-group-tab-lead"/,
    );
    // Only LEAD + QUALIFIED chips render under the lead tab.
    expect(html).toContain('data-testid="customers-stage-chip-LEAD"');
    expect(html).toContain('data-testid="customers-stage-chip-QUALIFIED"');
    expect(html).not.toContain('data-testid="customers-stage-chip-PROPOSAL"');
    expect(html).not.toContain('data-testid="customers-stage-chip-BUILD"');
    expect(html).not.toContain('data-testid="customers-stage-chip-CHURNED"');
  });

  it('?group=prospect renders only PROPOSAL + NEGOTIATION chips', () => {
    const html = render({
      initialPath: '/customers?group=prospect',
      group: 'prospect',
      effectiveStages: PROSPECT_STAGES,
    });
    expect(html).toContain('data-testid="customers-stage-chip-PROPOSAL"');
    expect(html).toContain('data-testid="customers-stage-chip-NEGOTIATION"');
    expect(html).not.toContain('data-testid="customers-stage-chip-LEAD"');
    expect(html).not.toContain('data-testid="customers-stage-chip-BUILD"');
  });

  it('?group=customer renders only the 10 customer-bucket stages', () => {
    const html = render({
      initialPath: '/customers?group=customer',
      group: 'customer',
      effectiveStages: CUSTOMER_STAGES,
    });
    for (const stage of CUSTOMER_STAGES) {
      expect(html).toContain(`data-testid="customers-stage-chip-${stage}"`);
    }
    expect(html).not.toContain('data-testid="customers-stage-chip-LEAD"');
    expect(html).not.toContain('data-testid="customers-stage-chip-PROPOSAL"');
    expect(html).not.toContain('data-testid="customers-stage-chip-LOST"');
    expect(html).not.toContain('data-testid="customers-stage-chip-CHURNED"');
  });

  it('All tab keeps every stage chip including LOST and CHURNED', () => {
    const html = render();
    for (const stage of ['LEAD', 'PROPOSAL', 'BUILD', 'LIVE_SLA', 'LOST', 'CHURNED']) {
      expect(html).toContain(`data-testid="customers-stage-chip-${stage}"`);
    }
  });

  it('?group=lead defensively filters out a non-lead row even if the API leaks one through', () => {
    const html = render({
      initialPath: '/customers?group=lead',
      group: 'lead',
      effectiveStages: LEAD_STAGES,
      customers: [
        makeCustomer({ id: 'l-1', name: 'Real Lead', currentStage: 'LEAD' }),
        makeCustomer({ id: 'b-1', name: 'Leaked Build', currentStage: 'BUILD' }),
      ],
    });
    expect(html).toContain('data-testid="customers-list-row-l-1"');
    expect(html).not.toContain('data-testid="customers-list-row-b-1"');
  });

  it('renders the kanban view with only the bucket stage columns when ?view=kanban&group=customer', () => {
    const html = render({
      initialPath: '/customers?view=kanban&group=customer',
      group: 'customer',
      effectiveStages: CUSTOMER_STAGES,
      customers: [makeCustomer({ id: 'c-build', currentStage: 'BUILD' })],
    });
    expect(html).toContain('data-testid="customers-kanban-view"');
    for (const stage of CUSTOMER_STAGES) {
      expect(html).toContain(`data-testid="kanban-column-${stage}"`);
    }
    expect(html).not.toContain('data-testid="kanban-column-LEAD"');
    expect(html).not.toContain('data-testid="kanban-column-PROPOSAL"');
  });
});
