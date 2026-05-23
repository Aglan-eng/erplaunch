/**
 * Phase 70.3 — closeout checklist surfaces on the Implementation tab
 * for HYPERCARE + LIVE_SLA customers, and only those stages.
 *
 * SSR static-markup checks. The CloseoutStep itself fans out into
 * useQuery/usePermissions; we don't drive those, we only pin that
 * the panel mount is gated by stage.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CustomerDetailPage } from '../src/pages/CustomerDetailPage';
import { AuthContext } from '../src/contexts/AuthContext';
import type { CustomerDetail } from '../src/lib/api';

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

function makeDetail(stage: string): CustomerDetail {
  return {
    id: 'c-closeout',
    name: 'Closeout Co',
    currentStage: stage as never,
    primaryOwnerName: 'Karim',
    primaryOwnerId: 'u-1',
    healthScore: 80,
    healthBand: 'green',
    renewalCount: 0,
    lastActivityAt: new Date().toISOString(),
    arr: null,
    customerAddress: null,
    primaryContactName: null,
    primaryContactEmail: null,
    primaryContactPhone: null,
    salesOwner: null,
    projectLeadOwner: { id: 'u-1', name: 'Karim' },
    csmOwner: null,
    arOwner: null,
    healthBreakdown: {
      score: 80,
      band: 'green',
      questionnaireCompletion: 25,
      blockersComponent: 25,
      overdueComponent: 25,
      pendingDecisionsComponent: 25,
      rawCounts: { blockers: 0, daysOverdue: 0, pendingDecisions: 0, questionnairePct: 1 },
    },
    stageHistory: [],
    stageWidget: null as never,
  } as CustomerDetail;
}

function render(stage: string): string {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(['customer-detail', 'c-closeout'], { customer: makeDetail(stage) });
  // Stub the closeout checklist query so CloseoutStep doesn't blow
  // up on an undefined queryFn in SSR — empty data is fine, we only
  // care that the wrapping panel mounts.
  qc.setQueryData(['closeout-checklist', 'c-closeout'], []);

  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/customers/c-closeout?tab=implementation']}>
          <Routes>
            <Route path="/customers/:id" element={<CustomerDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 70.3 — closeout checklist panel on Implementation tab', () => {
  it('renders for HYPERCARE customers', () => {
    const html = render('HYPERCARE');
    expect(html).toContain('data-testid="implementation-closeout-checklist"');
    expect(html).toContain('Closeout checklist');
    // Stage attribute is set on the panel so e2e tests can assert
    // the gating without re-deriving it.
    expect(html).toMatch(/data-stage="HYPERCARE"/);
  });

  it('renders for LIVE_SLA customers (completed handover stays viewable)', () => {
    const html = render('LIVE_SLA');
    expect(html).toContain('data-testid="implementation-closeout-checklist"');
    expect(html).toMatch(/data-stage="LIVE_SLA"/);
  });

  it('does not render for BUILD customers', () => {
    const html = render('BUILD');
    expect(html).not.toContain('data-testid="implementation-closeout-checklist"');
  });

  it('does not render for UAT customers (Hypercare has not started)', () => {
    const html = render('UAT');
    expect(html).not.toContain('data-testid="implementation-closeout-checklist"');
  });

  it('does not render for GOLIVE customers', () => {
    const html = render('GOLIVE');
    expect(html).not.toContain('data-testid="implementation-closeout-checklist"');
  });
});
