/**
 * Phase 77.5 — NextStepCard + PricingRow render initial values via
 * SSR. The actual focus-preservation behaviour (ref-guarded prop
 * resync so debounced auto-save no longer steals focus) requires a
 * DOM environment to exercise; the project runs `environment: 'node'`
 * tests with `renderToStaticMarkup`, so we pin the initial-render
 * shape here and the live-site behaviour is validated manually.
 *
 * What this catches: regressions where the cards stop rendering the
 * stored value (e.g. a ref-guard introduced that never seeds from the
 * customer prop on mount).
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CustomerDetailPage } from '../src/pages/CustomerDetailPage';
import { AuthContext } from '../src/contexts/AuthContext';
import type { CustomerDetail, CustomerPricingLine } from '../src/lib/api';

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

function makeLine(overrides: Partial<CustomerPricingLine> = {}): CustomerPricingLine {
  return {
    id: 'pl-1',
    customerId: 'c-focus',
    sortOrder: 0,
    label: 'Inventory module',
    qty: 10,
    unitPriceCents: 120_00,
    discountPct: 10,
    moduleId: null,
    lineTotalCents: 10 * 120_00 * 0.9,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeDetail(overrides: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    id: 'c-focus',
    name: 'Focus Co',
    currentStage: 'LEAD' as never,
    primaryOwnerName: 'Karim',
    primaryOwnerId: 'u-1',
    healthScore: 50,
    healthBand: 'yellow',
    renewalCount: 0,
    lastActivityAt: new Date().toISOString(),
    arr: null,
    qualScore: null,
    nextStepText: 'Hello',
    nextStepDueAt: null,
    nextStepOwnerUserId: null,
    pricingTotalCents: 10 * 120_00 * 0.9,
    customerAddress: null,
    primaryContactName: null,
    primaryContactEmail: null,
    primaryContactPhone: null,
    salesOwner: null,
    projectLeadOwner: null,
    csmOwner: null,
    arOwner: null,
    healthBreakdown: {
      score: 50,
      band: 'yellow',
      questionnaireCompletion: 20,
      blockersComponent: 10,
      overdueComponent: 10,
      pendingDecisionsComponent: 10,
      rawCounts: { blockers: 0, daysOverdue: 0, pendingDecisions: 0, questionnairePct: 0.5 },
    },
    stageHistory: [],
    stageWidget: {
      kind: 'LEAD',
      daysInStage: 2,
      targetDays: 14,
      qualScore: null,
      bantBudget: null,
      bantAuthority: null,
      bantNeed: null,
      bantTimeline: null,
    } as never,
    bantBudget: null,
    bantAuthority: null,
    bantNeed: null,
    bantTimeline: null,
    pricingLines: [makeLine()],
    ...overrides,
  } as CustomerDetail;
}

function render(detail: CustomerDetail): string {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(['customer-detail', detail.id], { customer: detail });
  qc.setQueryData(['team'], []);
  qc.setQueryData(['customer-pricing', detail.id], detail.pricingLines);

  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/customers/${detail.id}?tab=overview`]}>
          <Routes>
            <Route path="/customers/:id" element={<CustomerDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 77.5 — auto-save no longer steals focus mid-typing', () => {
  it('NextStepCard renders the stored nextStepText into the input value', () => {
    const html = render(makeDetail({ nextStepText: 'Call Ahmed re: pricing' }));
    expect(html).toContain('data-testid="next-step-card"');
    // SSR'd value attribute carries the stored text exactly — proves
    // the ref-guarded resync still seeds initial state from props.
    expect(html).toMatch(/data-testid="next-step-text"[^>]*value="Call Ahmed re: pricing"/);
  });

  it('PricingRow renders the stored label / qty / unit / discount into input values', () => {
    const line = makeLine({
      label: 'Inventory module',
      qty: 25,
      unitPriceCents: 240_00,
      discountPct: 15,
    });
    const detail = makeDetail({ pricingLines: [line] });
    const html = render(detail);
    expect(html).toContain('data-testid="pricing-card"');
    expect(html).toMatch(/data-testid="pricing-label-pl-1"[^>]*value="Inventory module"/);
    expect(html).toMatch(/data-testid="pricing-qty-pl-1"[^>]*value="25"/);
    expect(html).toMatch(/data-testid="pricing-unit-pl-1"[^>]*value="240"/);
    expect(html).toMatch(/data-testid="pricing-discount-pl-1"[^>]*value="15"/);
  });

  it('NextStepCard with null nextStepText renders empty value attribute', () => {
    const html = render(makeDetail({ nextStepText: null }));
    expect(html).toMatch(/data-testid="next-step-text"[^>]*value=""/);
  });
});
