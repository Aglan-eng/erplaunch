/**
 * Phase 71.1 — Projects board.
 *
 * Delivery-stage customers (DISCOVERY → HYPERCARE) framed as
 * implementation projects. Builds on the same primitives as
 * CustomersPage (CustomerListView + CustomerKanbanView) but stays
 * scoped to the six delivery stages — even with no user filter
 * active, a Lead / Won / Renewed / Churned customer must never
 * appear here, and the kanban must never show those columns.
 *
 *   - debounced search   (mirrors CustomersPage's useDebouncedValue)
 *   - stage filter chips (the six delivery stages only)
 *   - sort by name/stage/health/lastActivity
 *   - list ↔ kanban toggle
 *   - URL-persisted: search, stage, sort, order, view
 *
 * Row / card click → /customers/:id?tab=implementation.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, LayoutGrid, List, Search, X } from 'lucide-react';

import { AppShell } from '../components/SideNav';
import {
  customersApi,
  type CustomerStage,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CustomerListView,
  type ListSortField,
  type ListSortOrder,
} from '@/components/customers/CustomerListView';
import { CustomerKanbanView } from '@/components/customers/CustomerKanbanView';
import { stageDetail } from '@/components/customers/stageMetadata';

type ViewMode = 'list' | 'kanban';

/**
 * The six delivery stages a Project can sit in. The query is always
 * scoped to this list, regardless of user-applied filters.
 */
const DELIVERY_STAGES: ReadonlyArray<CustomerStage> = [
  'DISCOVERY',
  'SCOPING',
  'BUILD',
  'UAT',
  'GOLIVE',
  'HYPERCARE',
];

const DELIVERY_STAGE_SET = new Set<CustomerStage>(DELIVERY_STAGES);

// ─── URL-state helpers ─────────────────────────────────────────────────────

function readStages(params: URLSearchParams): CustomerStage[] {
  const raw = params.get('stage');
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is CustomerStage => DELIVERY_STAGE_SET.has(s as CustomerStage));
}

function readViewMode(params: URLSearchParams): ViewMode {
  return params.get('view') === 'kanban' ? 'kanban' : 'list';
}

function readSortField(params: URLSearchParams): ListSortField {
  const raw = params.get('sort');
  return raw === 'stage' || raw === 'health' || raw === 'lastActivity' ? raw : 'name';
}

function readSortOrder(params: URLSearchParams): ListSortOrder {
  return params.get('order') === 'desc' ? 'desc' : 'asc';
}

// ─── Debounced search hook (mirrors CustomersPage) ─────────────────────────

function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

// ─── Page ─────────────────────────────────────────────────────────────────

export function ProjectsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const viewMode = readViewMode(searchParams);
  const filteredStages = readStages(searchParams);
  const sortField = readSortField(searchParams);
  const sortOrder = readSortOrder(searchParams);

  const initialSearch = searchParams.get('search') ?? '';
  const [searchInput, setSearchInput] = useState(initialSearch);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  // Push debounced search → URL.
  useEffect(() => {
    const current = searchParams.get('search') ?? '';
    if (debouncedSearch === current) return;
    const next = new URLSearchParams(searchParams);
    if (debouncedSearch.trim().length === 0) next.delete('search');
    else next.set('search', debouncedSearch.trim());
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // The query is always scoped to delivery stages. When the user
  // applies a chip filter, intersect with the chip selection; with
  // no chips active, fall back to all six delivery stages. Either
  // way, a non-delivery stage can never reach the server filter or
  // the rendered output.
  const effectiveStages = useMemo<CustomerStage[]>(
    () => (filteredStages.length > 0 ? filteredStages : [...DELIVERY_STAGES]),
    [filteredStages],
  );

  const queryKey = useMemo(
    () => ['projects', { effectiveStages, sortField, sortOrder, debouncedSearch }],
    [effectiveStages, sortField, sortOrder, debouncedSearch],
  );

  const { data, isLoading, isError, error } = useQuery({
    queryKey,
    queryFn: () =>
      customersApi.list({
        stages: effectiveStages,
        sort: sortField,
        order: sortOrder,
        search: debouncedSearch.trim() || undefined,
      }),
  });

  // Defensive: even if the API ever returned a non-delivery row, the
  // Projects page filters it out at render time.
  const projects = (data?.customers ?? []).filter((c) =>
    DELIVERY_STAGE_SET.has(c.currentStage),
  );

  // ── URL setters ───────────────────────────────────────────────────────

  const setUrlParam = (key: string, value: string | null): void => {
    const next = new URLSearchParams(searchParams);
    if (value === null || value === '') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const toggleStage = (stage: CustomerStage): void => {
    const has = filteredStages.includes(stage);
    const nextStages = has
      ? filteredStages.filter((s) => s !== stage)
      : [...filteredStages, stage];
    setUrlParam('stage', nextStages.length > 0 ? nextStages.join(',') : null);
  };

  const setView = (mode: ViewMode): void =>
    setUrlParam('view', mode === 'list' ? null : 'kanban');

  const setSortFieldUrl = (field: ListSortField): void => {
    if (field === sortField) {
      setUrlParam('order', sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setUrlParam('sort', field);
      setUrlParam('order', 'asc');
    }
  };

  const clearAllFilters = (): void => {
    const next = new URLSearchParams();
    if (viewMode === 'kanban') next.set('view', 'kanban');
    setSearchParams(next, { replace: true });
    setSearchInput('');
  };

  const activeFilterCount =
    filteredStages.length + (debouncedSearch.trim() ? 1 : 0);

  // The kanban's onMove prop is required, but stage transitions on
  // the Projects board are intentionally view-only for this round —
  // the customer detail page owns the gated Advance flow. A no-op
  // handler keeps the prop contract satisfied; drag-drop will
  // visibly do nothing.
  const noopMove = (): void => {
    /* Projects board is read-only for stage moves in Phase 71.1 */
  };

  return (
    <AppShell>
      <main
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6"
        data-testid="projects-page"
      >
        <header className="mb-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-brand-600" />
            <div>
              <h1 className="text-xl font-bold text-gray-900">Projects</h1>
              <p className="text-xs text-gray-500 mt-0.5">
                {isLoading
                  ? 'Loading…'
                  : `${projects.length} project${projects.length === 1 ? '' : 's'} visible`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search projects…"
                data-testid="projects-search-input"
                aria-label="Search projects"
                className="w-64 pl-8 pr-3 py-1.5 text-sm rounded-lg border border-gray-200 bg-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>
            {/* View toggle */}
            <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setView('list')}
                data-testid="projects-view-toggle-list"
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                  viewMode === 'list'
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-gray-600 hover:text-gray-900',
                )}
                aria-pressed={viewMode === 'list'}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => setView('kanban')}
                data-testid="projects-view-toggle-kanban"
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                  viewMode === 'kanban'
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-gray-600 hover:text-gray-900',
                )}
                aria-pressed={viewMode === 'kanban'}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kanban
              </button>
            </div>
          </div>
        </header>

        {/* Stage filter chips — six delivery stages only. */}
        <div
          className="mb-4 flex flex-wrap items-center gap-2"
          data-testid="projects-filter-row"
        >
          <span className="text-[11px] uppercase tracking-wider font-semibold text-gray-400">
            Stage
          </span>
          {DELIVERY_STAGES.map((stage) => {
            const detail = stageDetail(stage);
            const active = filteredStages.includes(stage);
            return (
              <button
                key={stage}
                type="button"
                onClick={() => toggleStage(stage)}
                data-testid={`projects-stage-chip-${stage}`}
                className={cn(
                  'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium transition-colors border',
                  active
                    ? cn(detail.badgeClass, 'border-transparent')
                    : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300',
                )}
                aria-pressed={active}
              >
                {detail.label}
              </button>
            );
          })}
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              data-testid="projects-clear-filters"
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-100"
            >
              <X className="h-3 w-3" />
              Clear ({activeFilterCount})
            </button>
          )}
        </div>

        {/* Body */}
        {isError ? (
          <div
            className="bg-white border border-rose-200 rounded-lg px-4 py-8 text-center"
            data-testid="projects-error"
          >
            <p className="text-sm text-rose-700">
              Failed to load projects: {error instanceof Error ? error.message : 'Unknown error'}
            </p>
          </div>
        ) : isLoading ? (
          <div
            className="bg-white border border-gray-200 rounded-lg px-4 py-8 text-center"
            data-testid="projects-loading"
          >
            <p className="text-sm text-gray-500">Loading projects…</p>
          </div>
        ) : projects.length === 0 ? (
          <div
            className="bg-white border border-gray-200 rounded-lg px-4 py-16 text-center"
            data-testid="projects-empty"
          >
            <p className="text-sm font-medium text-gray-900">No active projects</p>
            <p className="text-xs text-gray-500 mt-1">
              {activeFilterCount > 0
                ? 'Try clearing filters or switching view.'
                : 'Projects appear here once a customer moves from Won into Discovery.'}
            </p>
          </div>
        ) : viewMode === 'kanban' ? (
          <CustomerKanbanView
            customers={projects}
            onMove={noopMove}
            stages={DELIVERY_STAGES}
            linkSuffix="?tab=implementation"
          />
        ) : (
          <CustomerListView
            customers={projects}
            sortField={sortField}
            sortOrder={sortOrder}
            onSortChange={setSortFieldUrl}
            linkSuffix="?tab=implementation"
          />
        )}
      </main>
    </AppShell>
  );
}
