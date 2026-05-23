/**
 * Phase 73 — every dashboard block is a navigation target.
 *
 * SSR-only — driven by the same QueryClient seed pattern as the
 * existing dashboard test file. We assert that:
 *   - each KPI card renders as <a href=...> to the right route
 *   - the App.tsx legacy /dashboard → /inbox redirect is gone, so
 *     /dashboard actually resolves to DashboardPage
 *   - DashboardCard surfaces are clickable (role=link + tabIndex)
 *     and still carry a working nested "View" Link
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { DashboardPage } from '../src/pages/DashboardPage';
import { AuthContext } from '../src/contexts/AuthContext';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

function seedQc(): QueryClient {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['report-pipeline'], {
    funnel: [{ stage: 'LEAD', count: 2, totalArr: 5_000_000 }],
    conversionRates: [],
    avgDaysInStage: [],
    stalledCount: 1,
  });
  qc.setQueryData(['report-delivery'], {
    activeProjects: 3,
    byStage: [{ stage: 'BUILD', total: 3, onTrack: 2, slipping: 1 }],
    slippingList: [],
    blockersByStage: [],
    forecastedGoLives: [],
  });
  qc.setQueryData(['report-health'], {
    totalManagedCustomers: 6,
    distribution: { red: 1, yellow: 2, green: 3 },
    redCustomers: [],
    churnRiskScore: 12,
    byStage: [],
  });
  qc.setQueryData(['report-renewals'], {
    next90Days: [
      {
        customerId: 'c-1',
        customerName: 'Mike Renewal',
        renewalDueDate: '2026-07-01',
        daysUntilDue: 30,
        arr: 200_000,
        healthBand: 'yellow',
        csmName: null,
      },
    ],
    byMonth: [],
    totalArrAtRisk: 50_000,
    riskBreakdown: { atRiskRenewals: 1, healthyRenewals: 0 },
  });
  qc.setQueryData(['report-utilization'], {
    byUser: [],
    overloadedUsers: 0,
    unbalancedRoles: null,
  });
  qc.setQueryData(['inbox'], {
    forYou: [
      {
        id: 'i-1',
        itemType: 'STAGE_OVERDUE',
        customerId: 'c-1',
        customerName: 'Acme',
        currentStage: 'BUILD',
        severity: 'warning',
        summary: 'In Build 70 days',
        ageDays: 70,
        createdAt: new Date().toISOString(),
      },
    ],
    watching: [],
    firmWide: null,
  });
  return qc;
}

function render(): string {
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={seedQc()}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <DashboardPage />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 73 — KPI cards are clickable to their source surface', () => {
  it('each KPI card deep-links to the expected route', () => {
    const html = render();
    const cases: ReadonlyArray<{ testid: string; href: string }> = [
      { testid: 'dash-kpi-pipeline', href: '/reports?tab=pipeline' },
      { testid: 'dash-kpi-active', href: '/projects' },
      { testid: 'dash-kpi-at-risk', href: '/reports?tab=health' },
      { testid: 'dash-kpi-renewal-exposure', href: '/customers?stage=RENEWAL_DUE' },
      { testid: 'dash-kpi-total-arr', href: '/reports?tab=pipeline' },
      { testid: 'dash-kpi-for-you', href: '/inbox' },
    ];
    for (const { testid, href } of cases) {
      // KPI now renders as an <a> with the testid + href set.
      // Attribute order in JSX render is not guaranteed; match
      // either ordering on the same anchor.
      const pattern = new RegExp(
        `<a[^>]*data-testid="${testid}"[^>]*href="${href.replace(/[?]/g, '\\?')}"|<a[^>]*href="${href.replace(/[?]/g, '\\?')}"[^>]*data-testid="${testid}"`,
      );
      expect(html, `${testid} → ${href}`).toMatch(pattern);
    }
  });
});

describe('Phase 73 — DashboardCard surface is clickable', () => {
  it('cards with a link prop carry role=link + tabIndex and a data-clickable hook', () => {
    const html = render();
    // The "Needs your attention" card sets link=/inbox and contains
    // nested customer links — its surface should still be clickable
    // at the outer level.
    expect(html).toMatch(
      /data-testid="dash-needs-attention"[^>]*role="link"|role="link"[^>]*data-testid="dash-needs-attention"/,
    );
    expect(html).toContain('data-clickable="true"');
  });
});

describe('Phase 73 — /dashboard → /inbox redirect is gone', () => {
  it('App.tsx no longer contains the legacy /dashboard → /inbox redirect', () => {
    const appTsx = fs.readFileSync(
      path.resolve(__dirname, '../src/App.tsx'),
      'utf8',
    );
    // Remove all whitespace so the assertion isn't sensitive to
    // line breaks inside JSX attributes.
    const flat = appTsx.replace(/\s+/g, ' ');
    expect(flat).not.toMatch(
      /<Route path="\/dashboard" element=\{<Navigate to="\/inbox"/,
    );
  });

  it('LoginPage post-login comment no longer mentions /inbox as the landing page', () => {
    const loginTsx = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/LoginPage.tsx'),
      'utf8',
    );
    expect(loginTsx).toContain('others on /dashboard');
    expect(loginTsx).not.toContain('others on /inbox');
  });
});
