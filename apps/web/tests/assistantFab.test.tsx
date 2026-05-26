/**
 * Phase 72 — Floating Assistant button SSR tests.
 *
 * AssistantFab sits at fixed bottom-right on every signed-in
 * screen and disappears while the panel is open. AppShell mounts
 * it inside the same AssistantProvider tree the existing trigger
 * already lives in, so `useAssistantPanel()` resolves identically.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import {
  AssistantProvider,
  AssistantFab,
} from '../src/components/assistant/AssistantPanel';
import { AppShell } from '../src/components/SideNav';
import { AuthContext } from '../src/contexts/AuthContext';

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

function render(node: React.ReactElement, route = '/dashboard'): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Phase 76.2 — SideNav (mounted by AppShell) now reads roles via
  // usePermissions(). Seed APP_ADMIN so the existing assertions
  // about chrome presence stay intact.
  qc.setQueryData(['me-permissions', null], {
    firmRoles: ['APP_ADMIN'],
    engagementRoles: [],
    effective: {},
    assignedModulesByRole: {},
  });
  return renderToStaticMarkup(
    <AuthContext.Provider value={fakeAuth()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path="*" element={node} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe('Phase 72 — AssistantFab', () => {
  it('renders inside the provider with the bottom-right fixed positioning', () => {
    const html = render(
      <AssistantProvider>
        <AssistantFab />
      </AssistantProvider>,
    );
    expect(html).toContain('data-testid="assistant-fab"');
    expect(html).toContain('aria-label="Open AI assistant"');
    // Pinned to bottom-right via Tailwind classes.
    expect(html).toMatch(/class="[^"]*\bfixed\b/);
    expect(html).toMatch(/class="[^"]*bottom-6/);
    expect(html).toMatch(/class="[^"]*right-6/);
  });

  it('disappears while the panel is open', () => {
    const html = render(
      <AssistantProvider initialOpen={true}>
        <AssistantFab />
      </AssistantProvider>,
    );
    expect(html).not.toContain('data-testid="assistant-fab"');
    // The panel itself is rendered though — sanity check the open
    // state really was applied.
    expect(html).toContain('data-testid="assistant-panel"');
  });

  it('AppShell mounts the FAB on every signed-in screen', () => {
    const html = render(
      <AppShell>
        <div data-testid="page-body">hello</div>
      </AppShell>,
    );
    expect(html).toContain('data-testid="app-shell"');
    expect(html).toContain('data-testid="assistant-fab"');
    expect(html).toContain('data-testid="page-body"');
  });

  it('AppShell mounts the FAB; Phase 75.3 retired the sidebar AssistantTrigger', () => {
    const html = render(
      <AppShell>
        <div />
      </AppShell>,
    );
    // Phase 75.3 — the sidebar entry was removed in favour of the
    // floating FAB. AssistantTrigger remains a named export so the
    // assistantPanel.test.tsx unit tests still cover it directly.
    expect(html).not.toContain('data-testid="assistant-trigger"');
    expect(html).toContain('data-testid="assistant-fab"');
  });

  it('FAB has a higher z-index than page content but below the panel', () => {
    const html = render(
      <AssistantProvider>
        <AssistantFab />
      </AssistantProvider>,
    );
    // FAB sits at z-30; the panel (which we asserted is NOT in the
    // markup here, since the provider is closed) would sit at z-40.
    expect(html).toMatch(/class="[^"]*z-30/);
  });
});
