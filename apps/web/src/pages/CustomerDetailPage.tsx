/**
 * Phase 52.4 — Customer Detail page.
 *
 * Replaces the Phase 52.2 stub. Four tabs (URL-state via `?tab=`):
 *   - overview (default): header + owner badges + health card +
 *     renewal counter + stage history strip + advance/rollback CTAs
 *   - documents: Proposal + SOW generation buttons (download PDF)
 *   - activity: chronological audit feed with type filters
 *   - settings: form to edit contact + owner assignments + ARR
 *
 * Phase 52.4 scope deliberately stops short of:
 *   - Inline name edit on the header (lives in Settings instead).
 *   - Full-fidelity proposal/SOW editor (the side-panel forms ship
 *     a "generate with defaults" surface; rich editing is later).
 *   - Per-row stored documents history (no Document table on
 *     customerId yet — section renders an explicit empty state).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  FileText,
  Activity as ActivityIcon,
  Settings as SettingsIcon,
  LayoutGrid,
  Wrench,
  Undo2,
  ArrowRight,
  Download,
  Loader2,
  ClipboardList,
  Layers,
  Sparkles,
  Briefcase,
  Folder,
} from 'lucide-react';

import {
  CUSTOMER_STAGES,
  customerPricingApi,
  customersApi,
  exportsApi,
  teamApi,
  type CustomerPricingLine,
  type CustomerActivity,
  type CustomerDetail,
  type CustomerPatch,
  type CustomerStage,
  type ProposalExportBody,
  type SowExportBody,
} from '@/lib/api';
import { HealthCard } from '@/components/customers/HealthCard';
import { OwnerBadge } from '@/components/customers/OwnerBadge';
import { StageHistoryStrip } from '@/components/customers/StageHistoryStrip';
import { StageWidget } from '@/components/customers/widgets';
import { HelpTip } from '@/components/guidance/HelpTip';
import type { DocumentDefinition } from '@/lib/api';
import { generatedDocumentsApi } from '@/lib/api';
import {
  focusForStage,
  type WorkspaceEntryId,
} from '@/components/customers/implementationFocus';
import {
  STAGE_DETAILS_ORDERED,
  formatRelativeTime,
  ownerInitials,
  stageDetail,
} from '@/components/customers/stageMetadata';
import { cn } from '@/lib/utils';
import { CloseoutStep } from '@/components/wizard/steps/CloseoutStep';

type Tab = 'overview' | 'documents' | 'implementation' | 'activity' | 'settings';

function readTab(params: URLSearchParams): Tab {
  const raw = params.get('tab');
  if (
    raw === 'documents' ||
    raw === 'implementation' ||
    raw === 'activity' ||
    raw === 'settings'
  ) {
    return raw;
  }
  return 'overview';
}

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

// ─── Page ─────────────────────────────────────────────────────────────────

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const customerId = id ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = readTab(searchParams);
  const queryClient = useQueryClient();

  const setTab = (next: Tab): void => {
    const np = new URLSearchParams(searchParams);
    if (next === 'overview') np.delete('tab');
    else np.set('tab', next);
    setSearchParams(np, { replace: true });
  };

  const detailQuery = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: () => customersApi.detail(customerId),
    enabled: customerId !== '',
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = (kind: ToastMessage['kind'], text: string): void => {
    const tid = Date.now() + Math.random();
    setToasts((p) => [...p, { id: tid, kind, text }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== tid)), 4000);
  };

  return (
      <main
        className="px-4 sm:px-6 lg:px-8 py-6"
        data-testid="customer-detail-page"
      >
        <Link
          to="/customers"
          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 mb-3"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          All customers
        </Link>

        {detailQuery.isLoading && (
          <div
            className="bg-white border border-slate-200 rounded-lg px-4 py-8 text-center"
            data-testid="customer-detail-loading"
          >
            <p className="text-sm text-slate-500">Loading customer…</p>
          </div>
        )}
        {detailQuery.isError && (
          <div
            className="bg-white border border-rose-200 rounded-lg px-4 py-8 text-center"
            data-testid="customer-detail-error"
          >
            <p className="text-sm text-rose-700">
              Failed to load customer:{' '}
              {detailQuery.error instanceof Error ? detailQuery.error.message : 'Unknown error'}
            </p>
          </div>
        )}

        {detailQuery.data?.customer && (
          <>
            <CustomerHeader
              customer={detailQuery.data.customer}
              onAdvanced={() => detailQuery.refetch()}
              onError={(msg) => pushToast('error', msg)}
              onSuccess={(msg) => pushToast('success', msg)}
            />

            <TabsBar tab={tab} onChange={setTab} />

            {tab === 'overview' && (
              <OverviewTab customer={detailQuery.data.customer} />
            )}
            {tab === 'documents' && (
              <DocumentsTab
                customer={detailQuery.data.customer}
                onSuccess={(msg) => pushToast('success', msg)}
                onError={(msg) => pushToast('error', msg)}
              />
            )}
            {tab === 'implementation' && (
              <ImplementationTab customer={detailQuery.data.customer} onChangeTab={setTab} />
            )}
            {tab === 'activity' && (
              <ActivityTab customerId={detailQuery.data.customer.id} />
            )}
            {tab === 'settings' && (
              <SettingsTab
                customer={detailQuery.data.customer}
                onSaved={(updated) => {
                  queryClient.setQueryData(['customer-detail', customerId], { customer: updated });
                  pushToast('success', 'Customer details saved');
                }}
                onError={(msg) => pushToast('error', msg)}
              />
            )}
          </>
        )}

        {toasts.length > 0 && (
          <div
            className="fixed bottom-6 right-6 flex flex-col gap-2 z-50"
            data-testid="customer-detail-toasts"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                role="status"
                data-testid={`customer-detail-toast-${t.kind}`}
                className={cn(
                  'rounded-lg px-4 py-2.5 text-sm shadow-lg border max-w-md',
                  t.kind === 'success'
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-rose-50 text-rose-900 border-rose-200',
                )}
              >
                {t.text}
              </div>
            ))}
          </div>
        )}
      </main>
  );
}

// ─── Header ────────────────────────────────────────────────────────────────

interface CustomerHeaderProps {
  customer: CustomerDetail;
  onAdvanced: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

function CustomerHeader({ customer, onAdvanced, onSuccess, onError }: CustomerHeaderProps) {
  const stage = stageDetail(customer.currentStage);
  const stageIdx = CUSTOMER_STAGES.indexOf(customer.currentStage);
  const nextStage =
    stageIdx >= 0 && stageIdx < CUSTOMER_STAGES.length - 3
      ? CUSTOMER_STAGES[stageIdx + 1]
      : null;
  const prevStage = stageIdx > 0 ? CUSTOMER_STAGES[stageIdx - 1] : null;

  const transition = useMutation({
    mutationFn: (vars: { toStage: CustomerStage; reason?: string }) =>
      customersApi.transitionStage(customer.id, vars),
    onSuccess: (resp) => {
      onSuccess(`Moved to ${stageDetail(resp.customer.currentStage).label}`);
      onAdvanced();
    },
    onError: (err) => {
      // Phase 70.2 — surface the server's message when present so the
      // user sees "Cannot move to Go-live — N unresolved critical
      // issue(s) must be resolved first." rather than axios's generic
      // "Request failed with status code 409".
      const axiosBody = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error;
      const serverMessage = axiosBody?.message;
      const fallback = err instanceof Error ? err.message : 'Stage transition failed';
      onError(serverMessage || fallback);
    },
  });

  return (
    <header
      className="bg-white border border-slate-200 rounded-xl px-5 py-4 mb-4"
      data-testid="customer-header"
    >
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 truncate">{customer.name}</h1>
          <div className="flex items-center gap-2 mt-1">
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                stage.badgeClass,
              )}
              data-testid="customer-header-stage"
            >
              {stage.label}
            </span>
            <HelpTip
              testid="helptip-stage"
              label="Customer lifecycle stage"
              body="Every customer flows through 14 stages, left-to-right: Lead → Qualified → Proposal → Negotiation → Won → Discovery → Scoping → Build → UAT → Go-live → Hypercare → Live SLA → Renewal Due → Renewed. Use Advance to move them forward or Roll back to step them back; every change is logged."
            />
            {customer.renewalCount > 0 && (
              <span
                className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700"
                data-testid="customer-header-renewals"
                title={`${customer.renewalCount} renewal${customer.renewalCount === 1 ? '' : 's'}`}
              >
                ↻ {customer.renewalCount} renewal{customer.renewalCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {prevStage && (
            <button
              type="button"
              onClick={() => {
                const reason = window.prompt('Reason for rolling back?') ?? undefined;
                transition.mutate({ toStage: prevStage, reason });
              }}
              disabled={transition.isPending}
              data-testid="customer-header-rollback"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Roll back to {stageDetail(prevStage).label}
            </button>
          )}
          {nextStage && (
            <button
              type="button"
              onClick={() => {
                transition.mutate({ toStage: nextStage });
              }}
              disabled={transition.isPending}
              data-testid="customer-header-advance"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              Advance to {stageDetail(nextStage).label}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
          Owners
        </span>
        <HelpTip
          testid="helptip-owners"
          label="The four owner roles"
          body="Each customer has four owners. Sales owns Lead→Won. Project Lead owns Discovery→Go-live. CSM owns Hypercare→Renewed. AR owns invoicing the whole time. The highlighted badge is whoever's currently in charge based on the stage."
        />
      </div>
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-2"
        data-testid="customer-header-owners"
      >
        <OwnerBadge
          label="Sales"
          owner={customer.salesOwner}
          editHref={`/customers/${customer.id}?tab=settings`}
          active={customer.primaryOwnerId === customer.salesOwner?.id}
        />
        <OwnerBadge
          label="Project Lead"
          owner={customer.projectLeadOwner}
          editHref={`/customers/${customer.id}?tab=settings`}
          active={customer.primaryOwnerId === customer.projectLeadOwner?.id}
        />
        <OwnerBadge
          label="CSM"
          owner={customer.csmOwner}
          editHref={`/customers/${customer.id}?tab=settings`}
          active={customer.primaryOwnerId === customer.csmOwner?.id}
        />
        <OwnerBadge
          label="AR"
          owner={customer.arOwner}
          editHref={`/customers/${customer.id}?tab=settings`}
        />
      </div>
    </header>
  );
}

// ─── Tabs bar ──────────────────────────────────────────────────────────────

interface TabsBarProps {
  tab: Tab;
  onChange: (next: Tab) => void;
}

function TabsBar({ tab, onChange }: TabsBarProps) {
  const tabs: Array<{ key: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'documents', label: 'Documents', icon: FileText },
    { key: 'implementation', label: 'Implementation', icon: Wrench },
    { key: 'activity', label: 'Activity', icon: ActivityIcon },
    { key: 'settings', label: 'Settings', icon: SettingsIcon },
  ];
  return (
    <nav
      className="flex items-center gap-1 border-b border-slate-200 mb-4"
      aria-label="Customer detail tabs"
      data-testid="customer-detail-tabs"
    >
      {tabs.map((t) => {
        const Icon = t.icon;
        const active = tab === t.key;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => onChange(t.key)}
            data-testid={`customer-detail-tab-${t.key}`}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors',
              active
                ? 'text-brand-700 border-brand-500'
                : 'text-slate-500 border-transparent hover:text-slate-900',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}

// ─── Overview tab ──────────────────────────────────────────────────────────

const QUAL_STAGES: ReadonlyArray<string> = ['LEAD', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION'];

function OverviewTab({ customer }: { customer: CustomerDetail }) {
  return (
    <div className="space-y-4" data-testid="tab-overview">
      <StageWidget detail={customer} />
      {QUAL_STAGES.includes(customer.currentStage) && (
        <QualificationCard customer={customer} />
      )}
      <NextStepCard customer={customer} />
      {QUAL_STAGES.includes(customer.currentStage) && (
        <PricingCard customer={customer} />
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-1">
          <HealthCard breakdown={customer.healthBreakdown} />
        </div>
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Stage history</h2>
        <StageHistoryStrip history={customer.stageHistory} />
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Last activity
            </dt>
            <dd className="text-slate-900">{formatRelativeTime(customer.lastActivityAt)}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              ARR
            </dt>
            <dd className="text-slate-900 tabular-nums">
              {customer.arr == null
                ? '—'
                : `$${customer.arr.toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Address
            </dt>
            <dd className="text-slate-900">{customer.customerAddress ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Primary contact
            </dt>
            <dd className="text-slate-900">
              {customer.primaryContactName ?? '—'}
              {customer.primaryContactEmail && (
                <span className="text-slate-500 text-xs ml-2">{customer.primaryContactEmail}</span>
              )}
            </dd>
          </div>
        </dl>
        </div>
      </div>
    </div>
  );
}

// ─── Qualification card (Phase 77.1) ──────────────────────────────────────

function qualBandClient(score: number | null): 'cold' | 'warm' | 'hot' | 'unknown' {
  if (score == null) return 'unknown';
  if (score < 30) return 'cold';
  if (score < 70) return 'warm';
  return 'hot';
}

const QUAL_BAND_STYLES: Record<'cold' | 'warm' | 'hot' | 'unknown', string> = {
  cold: 'bg-slate-100 text-slate-700 border-slate-200',
  warm: 'bg-amber-100 text-amber-800 border-amber-200',
  hot: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  unknown: 'bg-slate-100 text-slate-500 border-slate-200',
};

const BUDGET_OPTIONS: ReadonlyArray<{ value: 'CONFIRMED' | 'ESTIMATED' | 'UNKNOWN'; label: string }> = [
  { value: 'UNKNOWN', label: 'Unknown' },
  { value: 'ESTIMATED', label: 'Estimated' },
  { value: 'CONFIRMED', label: 'Confirmed' },
];
const AUTHORITY_OPTIONS: ReadonlyArray<{
  value: 'DECISION_MAKER' | 'INFLUENCER' | 'USER' | 'UNKNOWN';
  label: string;
}> = [
  { value: 'UNKNOWN', label: 'Unknown' },
  { value: 'USER', label: 'User' },
  { value: 'INFLUENCER', label: 'Influencer' },
  { value: 'DECISION_MAKER', label: 'Decision maker' },
];
const NEED_OPTIONS: ReadonlyArray<{
  value: 'CRITICAL' | 'IMPORTANT' | 'NICE_TO_HAVE' | 'UNKNOWN';
  label: string;
}> = [
  { value: 'UNKNOWN', label: 'Unknown' },
  { value: 'NICE_TO_HAVE', label: 'Nice to have' },
  { value: 'IMPORTANT', label: 'Important' },
  { value: 'CRITICAL', label: 'Critical' },
];
const TIMELINE_OPTIONS: ReadonlyArray<{
  value: 'WITHIN_3M' | 'THREE_TO_6M' | 'SIX_TO_12M' | 'BEYOND_12M' | 'UNKNOWN';
  label: string;
}> = [
  { value: 'UNKNOWN', label: 'Unknown' },
  { value: 'BEYOND_12M', label: 'Beyond 12 months' },
  { value: 'SIX_TO_12M', label: '6–12 months' },
  { value: 'THREE_TO_6M', label: '3–6 months' },
  { value: 'WITHIN_3M', label: 'Within 3 months' },
];

function QualificationCard({ customer }: { customer: CustomerDetail }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (patch: CustomerPatch) => customersApi.update(customer.id, patch),
    onSuccess: (resp) => {
      queryClient.setQueryData(['customer-detail', customer.id], { customer: resp.customer });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  const band = qualBandClient(customer.qualScore);
  const score = customer.qualScore;

  const selectCls =
    'w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 disabled:opacity-60';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5" data-testid="qualification-card">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Qualification</h2>
          <p className="text-xs text-slate-500 mt-0.5">BANT — Budget, Authority, Need, Timeline</p>
        </div>
        <div
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums',
            QUAL_BAND_STYLES[band],
          )}
          data-testid="qual-score-pill"
        >
          <span className="uppercase tracking-wider text-[10px] opacity-70">Score</span>
          <span>{score == null ? '—' : score}</span>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Budget
          </span>
          <select
            className={selectCls}
            value={customer.bantBudget ?? 'UNKNOWN'}
            disabled={mutation.isPending}
            onChange={(e) =>
              mutation.mutate({
                bantBudget: e.target.value as 'CONFIRMED' | 'ESTIMATED' | 'UNKNOWN',
              })
            }
            data-testid="bant-budget"
          >
            {BUDGET_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Authority
          </span>
          <select
            className={selectCls}
            value={customer.bantAuthority ?? 'UNKNOWN'}
            disabled={mutation.isPending}
            onChange={(e) =>
              mutation.mutate({
                bantAuthority: e.target.value as
                  | 'DECISION_MAKER'
                  | 'INFLUENCER'
                  | 'USER'
                  | 'UNKNOWN',
              })
            }
            data-testid="bant-authority"
          >
            {AUTHORITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Need
          </span>
          <select
            className={selectCls}
            value={customer.bantNeed ?? 'UNKNOWN'}
            disabled={mutation.isPending}
            onChange={(e) =>
              mutation.mutate({
                bantNeed: e.target.value as
                  | 'CRITICAL'
                  | 'IMPORTANT'
                  | 'NICE_TO_HAVE'
                  | 'UNKNOWN',
              })
            }
            data-testid="bant-need"
          >
            {NEED_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Timeline
          </span>
          <select
            className={selectCls}
            value={customer.bantTimeline ?? 'UNKNOWN'}
            disabled={mutation.isPending}
            onChange={(e) =>
              mutation.mutate({
                bantTimeline: e.target.value as
                  | 'WITHIN_3M'
                  | 'THREE_TO_6M'
                  | 'SIX_TO_12M'
                  | 'BEYOND_12M'
                  | 'UNKNOWN',
              })
            }
            data-testid="bant-timeline"
          >
            {TIMELINE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

// ─── Next-step card (Phase 77.2) ──────────────────────────────────────────

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function nextStepRelative(due: string, today: string = todayIsoDate()): string {
  const a = new Date(`${due}T00:00:00Z`).getTime();
  const b = new Date(`${today}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return due;
  const diff = Math.round((a - b) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  if (diff > 1 && diff <= 30) return `in ${diff} days`;
  if (diff < -1 && diff >= -30) return `${Math.abs(diff)} days ago`;
  return due;
}

function NextStepCard({ customer }: { customer: CustomerDetail }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState(customer.nextStepText ?? '');
  const [dueAt, setDueAt] = useState(customer.nextStepDueAt ?? '');
  const [ownerId, setOwnerId] = useState(customer.nextStepOwnerUserId ?? '');
  const saveTextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Phase 77.5 — Track the value we last sent to / received from the
  // server so the customer-prop resync effect can skip when the local
  // state is already in sync (typing in progress would otherwise lose
  // focus on every debounced save).
  const lastSyncedText = useRef<string>(customer.nextStepText ?? '');
  const lastSyncedDueAt = useRef<string>(customer.nextStepDueAt ?? '');
  const lastSyncedOwnerId = useRef<string>(customer.nextStepOwnerUserId ?? '');

  const teamQuery = useQuery({
    queryKey: ['team'],
    queryFn: () => teamApi.listTeam(),
    staleTime: 60_000,
  });
  const teamMembers = teamQuery.data ?? [];

  useEffect(() => {
    const incoming = customer.nextStepText ?? '';
    if (incoming !== lastSyncedText.current) {
      setText(incoming);
      lastSyncedText.current = incoming;
    }
  }, [customer.nextStepText]);
  useEffect(() => {
    const incoming = customer.nextStepDueAt ?? '';
    if (incoming !== lastSyncedDueAt.current) {
      setDueAt(incoming);
      lastSyncedDueAt.current = incoming;
    }
  }, [customer.nextStepDueAt]);
  useEffect(() => {
    const incoming = customer.nextStepOwnerUserId ?? '';
    if (incoming !== lastSyncedOwnerId.current) {
      setOwnerId(incoming);
      lastSyncedOwnerId.current = incoming;
    }
  }, [customer.nextStepOwnerUserId]);

  const mutation = useMutation({
    mutationFn: (patch: CustomerPatch) => customersApi.update(customer.id, patch),
    onSuccess: (resp) => {
      queryClient.setQueryData(['customer-detail', customer.id], { customer: resp.customer });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
    },
  });

  // Debounced text auto-save (Phase 77.3 fix 2).
  const scheduleTextSave = (nextValue: string): void => {
    if (saveTextTimer.current) clearTimeout(saveTextTimer.current);
    saveTextTimer.current = setTimeout(() => {
      const trimmed = nextValue.trim();
      const next = trimmed === '' ? null : trimmed;
      if (next !== (customer.nextStepText ?? null)) {
        lastSyncedText.current = next ?? '';
        mutation.mutate({ nextStepText: next });
      }
    }, 600);
  };

  useEffect(() => {
    return () => {
      if (saveTextTimer.current) clearTimeout(saveTextTimer.current);
    };
  }, []);

  const inputCls =
    'w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 disabled:opacity-60';

  const today = todayIsoDate();
  const badge = (() => {
    if (!customer.nextStepDueAt) return null;
    if (customer.nextStepDueAt < today) {
      return (
        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
          Overdue
        </span>
      );
    }
    if (customer.nextStepDueAt === today) {
      return (
        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
          Due today
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
        Due {nextStepRelative(customer.nextStepDueAt)}
      </span>
    );
  })();

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5" data-testid="next-step-card">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
            Next step
            {mutation.isPending && (
              <span
                className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500"
                data-testid="next-step-saving"
              >
                Saving…
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            What&rsquo;s the next thing that needs to happen, and when?
          </p>
        </div>
        {badge}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
        <label className="block sm:col-span-3">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            What&rsquo;s next
          </span>
          <input
            type="text"
            className={inputCls}
            value={text}
            placeholder="Call Ahmed re: pricing"
            onChange={(e) => {
              setText(e.target.value);
              scheduleTextSave(e.target.value);
            }}
            data-testid="next-step-text"
          />
        </label>
        <label className="block sm:col-span-1">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Due
          </span>
          <input
            type="date"
            className={inputCls}
            value={dueAt}
            onChange={(e) => {
              setDueAt(e.target.value);
              // Date pickers fire onChange immediately — save right away
              // instead of waiting for blur.
              const patch: CustomerPatch = {
                nextStepDueAt: e.target.value === '' ? null : e.target.value,
              };
              if (patch.nextStepDueAt !== (customer.nextStepDueAt ?? null)) {
                lastSyncedDueAt.current = e.target.value;
                mutation.mutate(patch);
              }
            }}
            data-testid="next-step-due"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Owner
          </span>
          <select
            className={inputCls}
            value={ownerId}
            onChange={(e) => {
              setOwnerId(e.target.value);
              const nextOwner = e.target.value === '' ? null : e.target.value;
              if (nextOwner !== (customer.nextStepOwnerUserId ?? null)) {
                lastSyncedOwnerId.current = e.target.value;
                mutation.mutate({ nextStepOwnerUserId: nextOwner });
              }
            }}
            data-testid="next-step-owner"
          >
            <option value="">Unassigned</option>
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name || m.email || m.id}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

// ─── Pricing card (Phase 77.4) ─────────────────────────────────────────────

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function PricingCard({ customer }: { customer: CustomerDetail }) {
  const queryClient = useQueryClient();
  const linesQuery = useQuery({
    queryKey: ['customer-pricing', customer.id],
    queryFn: () => customerPricingApi.list(customer.id),
    initialData: customer.pricingLines as CustomerPricingLine[],
  });
  const lines = linesQuery.data ?? [];

  const totalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);

  const refetchAndInvalidate = (): void => {
    void linesQuery.refetch();
    queryClient.invalidateQueries({ queryKey: ['customer-detail', customer.id] });
    queryClient.invalidateQueries({ queryKey: ['customers'] });
  };

  const addMutation = useMutation({
    mutationFn: () => customerPricingApi.create(customer.id, { label: 'New line' }),
    onSuccess: refetchAndInvalidate,
  });
  const removeMutation = useMutation({
    mutationFn: (lineId: string) => customerPricingApi.remove(customer.id, lineId),
    onSuccess: refetchAndInvalidate,
  });

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5" data-testid="pricing-card">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Pricing</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Build the line items that will roll up into the proposal.
          </p>
        </div>
        <div
          className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 tabular-nums"
          data-testid="pricing-grand-total"
        >
          <span className="uppercase tracking-wider text-[10px] opacity-70">Grand total</span>
          <span>{fmtUsd(totalCents)}</span>
        </div>
      </div>
      {lines.length === 0 ? (
        <p className="text-sm text-slate-500 italic" data-testid="pricing-empty">
          No pricing lines yet. Add one to start building the proposal.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                <th className="py-2 pr-3">Label</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Unit ($)</th>
                <th className="py-2 px-3 text-right">Disc %</th>
                <th className="py-2 px-3 text-right">Line total</th>
                <th className="py-2 pl-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line) => (
                <PricingRow
                  key={line.id}
                  customerId={customer.id}
                  line={line}
                  onRemove={() => removeMutation.mutate(line.id)}
                  onSaved={refetchAndInvalidate}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3">
        <button
          type="button"
          onClick={() => addMutation.mutate()}
          disabled={addMutation.isPending}
          data-testid="pricing-add-line"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          + Add line
        </button>
      </div>
    </div>
  );
}

interface PricingRowProps {
  customerId: string;
  line: CustomerPricingLine;
  onRemove: () => void;
  onSaved: () => void;
}

function PricingRow({ customerId, line, onRemove, onSaved }: PricingRowProps) {
  const [label, setLabel] = useState(line.label);
  const [qty, setQty] = useState(String(line.qty));
  const [unit, setUnit] = useState(String(line.unitPriceCents / 100));
  const [discount, setDiscount] = useState(String(line.discountPct));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Phase 77.5 — per-input "last synced" refs so the prop resync below
  // skips when local state is already ahead (mid-typing wouldn't lose
  // focus on every debounced save).
  const lastSyncedLabel = useRef<string>(line.label);
  const lastSyncedQty = useRef<string>(String(line.qty));
  const lastSyncedUnit = useRef<string>(String(line.unitPriceCents / 100));
  const lastSyncedDiscount = useRef<string>(String(line.discountPct));

  useEffect(() => {
    if (line.label !== lastSyncedLabel.current) {
      setLabel(line.label);
      lastSyncedLabel.current = line.label;
    }
  }, [line.label]);
  useEffect(() => {
    const incoming = String(line.qty);
    if (incoming !== lastSyncedQty.current) {
      setQty(incoming);
      lastSyncedQty.current = incoming;
    }
  }, [line.qty]);
  useEffect(() => {
    const incoming = String(line.unitPriceCents / 100);
    if (incoming !== lastSyncedUnit.current) {
      setUnit(incoming);
      lastSyncedUnit.current = incoming;
    }
  }, [line.unitPriceCents]);
  useEffect(() => {
    const incoming = String(line.discountPct);
    if (incoming !== lastSyncedDiscount.current) {
      setDiscount(incoming);
      lastSyncedDiscount.current = incoming;
    }
  }, [line.discountPct]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const scheduleSave = (patch: {
    label?: string;
    qty?: number;
    unitPriceCents?: number;
    discountPct?: number;
  }): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        await customerPricingApi.update(customerId, line.id, patch);
        onSaved();
      } catch {
        // Best-effort save — error states tracked in a future round.
      }
    }, 600);
  };

  const qtyNum = Number(qty) || 0;
  const unitCents = Math.round((Number(unit) || 0) * 100);
  const discNum = Math.max(0, Math.min(100, Number(discount) || 0));
  const lineTotalCents = Math.max(0, Math.round(qtyNum * unitCents * (1 - discNum / 100)));

  const inputCls =
    'w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40';

  return (
    <tr data-testid={`pricing-row-${line.id}`}>
      <td className="py-2 pr-3">
        <input
          type="text"
          className={inputCls}
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
            lastSyncedLabel.current = e.target.value;
            scheduleSave({ label: e.target.value });
          }}
          data-testid={`pricing-label-${line.id}`}
        />
      </td>
      <td className="py-2 px-3 text-right">
        <input
          type="number"
          min={0}
          step={1}
          className={`${inputCls} text-right tabular-nums w-20`}
          value={qty}
          onChange={(e) => {
            setQty(e.target.value);
            lastSyncedQty.current = String(
              Math.max(0, Math.floor(Number(e.target.value) || 0)),
            );
            scheduleSave({ qty: Math.max(0, Math.floor(Number(e.target.value) || 0)) });
          }}
          data-testid={`pricing-qty-${line.id}`}
        />
      </td>
      <td className="py-2 px-3 text-right">
        <input
          type="number"
          min={0}
          step={1}
          className={`${inputCls} text-right tabular-nums w-24`}
          value={unit}
          onChange={(e) => {
            setUnit(e.target.value);
            const cents = Math.max(0, Math.round((Number(e.target.value) || 0) * 100));
            lastSyncedUnit.current = String(cents / 100);
            scheduleSave({ unitPriceCents: cents });
          }}
          data-testid={`pricing-unit-${line.id}`}
        />
      </td>
      <td className="py-2 px-3 text-right">
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          className={`${inputCls} text-right tabular-nums w-16`}
          value={discount}
          onChange={(e) => {
            setDiscount(e.target.value);
            const clamped = Math.max(0, Math.min(100, Number(e.target.value) || 0));
            lastSyncedDiscount.current = String(clamped);
            scheduleSave({ discountPct: clamped });
          }}
          data-testid={`pricing-discount-${line.id}`}
        />
      </td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">
        {fmtUsd(lineTotalCents)}
      </td>
      <td className="py-2 pl-3">
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove line"
          data-testid={`pricing-remove-${line.id}`}
          className="text-slate-400 hover:text-rose-600 transition-colors px-2"
        >
          ✕
        </button>
      </td>
    </tr>
  );
}

// ─── Implementation tab (Phase 54.1) ──────────────────────────────────────

interface ImplementationTabProps {
  customer: CustomerDetail;
  onChangeTab: (next: Tab) => void;
}

interface WorkspaceEntry {
  id: WorkspaceEntryId;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
}

const PRE_WON_STAGES: ReadonlyArray<string> = [
  'LEAD',
  'QUALIFIED',
  'PROPOSAL',
  'NEGOTIATION',
];

function ImplementationTab({ customer, onChangeTab }: ImplementationTabProps) {
  const isPreWon = PRE_WON_STAGES.includes(customer.currentStage);
  const id = customer.id;
  const back = `from=customer&customerId=${id}`;
  const focus = focusForStage(customer.currentStage);
  const isTerminal = focus.tone === 'muted';

  const entries: WorkspaceEntry[] = [
    {
      id: 'data-collection',
      title: 'Discovery & Data Collection',
      description:
        'Run the discovery questionnaire and capture the customer\'s real-world processes. Feeds every downstream generator.',
      icon: ClipboardList,
      to: `/engagements/${id}/data-collection?${back}`,
    },
    {
      id: 'documents',
      title: 'Generate Documents',
      description:
        'The full document generator surface — proposals, SOWs, status reports, configuration workbooks, runbooks, and more.',
      icon: Sparkles,
      to: `/engagements/${id}/documents?${back}`,
    },
    {
      id: 'status-report',
      title: 'Status Report',
      description:
        'Roll-up of risks, issues, decisions, and progress per stage. Print-optimised for sponsor meetings.',
      icon: Briefcase,
      to: `/engagements/${id}/status-report?${back}`,
    },
    {
      id: 'vertical-workspace',
      title: 'Vertical Workspace',
      description:
        'Industry-specific accelerator workspace — pre-built modules, flows, and data shapes for the customer\'s vertical.',
      icon: Layers,
      to: `/engagements/${id}/vertical?${back}`,
    },
    {
      id: 'jobs',
      title: 'Generation Jobs',
      description:
        'Browse outputs from past generation runs — solution design bundles, NetSuite SDF projects, deliverable ZIPs.',
      icon: Folder,
      to: `/engagements/${id}/jobs/latest?${back}`,
    },
  ];

  // Phase 54.3 — re-order so the stage's relevant tools surface first.
  const relevant = new Set<string>(focus.relevantTools);
  const sortedEntries = [...entries].sort((a, b) => {
    const aR = relevant.has(a.id);
    const bR = relevant.has(b.id);
    if (aR && !bR) return -1;
    if (!aR && bR) return 1;
    return 0;
  });

  const handlePrimaryAction = (): void => {
    if (focus.primaryAction.targetTab) {
      onChangeTab(focus.primaryAction.targetTab);
      return;
    }
    // (targetRoute lands as a Link below — handlePrimaryAction is only
    // wired to targetTab actions for v1.)
  };

  return (
    <div className="space-y-4" data-testid="tab-implementation">
      {/* Phase 54.3 — stage-focus panel. */}
      <section
        className={cn(
          'border rounded-xl p-5',
          isTerminal
            ? 'bg-slate-50 border-slate-200'
            : 'bg-gradient-to-br from-brand-50 to-white border-brand-200',
        )}
        data-testid="implementation-focus"
        data-stage={customer.currentStage}
      >
        <header className="flex items-start gap-3">
          <div
            className={cn(
              'flex-shrink-0 h-9 w-9 rounded-lg flex items-center justify-center',
              isTerminal ? 'bg-slate-100 text-slate-500' : 'bg-brand-100 text-brand-700',
            )}
          >
            <Wrench className="h-4 w-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                Your focus at this stage — {stageDetail(customer.currentStage).label}
              </p>
              <HelpTip
                testid="helptip-implementation-focus"
                label="Stage-aware implementation focus"
                body="Every customer moves through the same lifecycle — this panel shows the implementation work that matters at the customer's current stage. The full toolset is always reachable below."
              />
            </div>
            <h2
              data-testid="implementation-focus-headline"
              className="text-base font-bold text-slate-900 mt-1"
            >
              {focus.focusHeadline}
            </h2>
            <p
              data-testid="implementation-focus-body"
              className="text-sm text-slate-600 mt-1 leading-relaxed"
            >
              {focus.focusBody}
            </p>
            {focus.primaryAction.targetTab && (
              <button
                type="button"
                onClick={handlePrimaryAction}
                data-testid="implementation-focus-primary-action"
                className={cn(
                  'mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold',
                  isTerminal
                    ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    : 'bg-brand-600 text-white hover:bg-brand-700',
                )}
              >
                {focus.primaryAction.label}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </header>
      </section>

      {/* Phase 70.3 — closeout checklist surfaces on the customer page
          while the project is in Hypercare (the active sign-off stage)
          and stays viewable in Live SLA so the completed handover
          record remains accessible. The panel reuses the wizard's
          CloseoutStep — self-contained, takes engagementId, and in
          this codebase customer.id IS engagementId. */}
      {(customer.currentStage === 'HYPERCARE' || customer.currentStage === 'LIVE_SLA') && (
        <section
          data-testid="implementation-closeout-checklist"
          data-stage={customer.currentStage}
          className="border border-slate-200 rounded-xl p-5 bg-white"
        >
          <header className="mb-3">
            <h2 className="text-base font-bold text-slate-900">Closeout checklist</h2>
            <p className="text-sm text-slate-600 mt-1">
              {customer.currentStage === 'HYPERCARE'
                ? 'Complete the 9-item checklist to hand over from Hypercare into Live SLA. Both sign-offs must be done before Hypercare can close.'
                : 'Completed handover record. Sign-offs are locked once Live SLA is active.'}
            </p>
          </header>
          <CloseoutStep engagementId={customer.id} />
        </section>
      )}

      {isPreWon && (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          data-testid="implementation-prewon-note"
        >
          This customer is still at the{' '}
          <span className="font-semibold">{stageDetail(customer.currentStage).label}</span>{' '}
          stage. Implementation tooling unlocks fully once the deal moves to Won — but
          you can still poke around below.
        </div>
      )}

      <div
        className="grid grid-cols-1 md:grid-cols-2 gap-3"
        data-testid="implementation-entries"
      >
        {sortedEntries.map((entry) => {
          const isRelevant = relevant.has(entry.id);
          return (
            <WorkspaceCard
              key={entry.id}
              entry={entry}
              highlighted={isRelevant}
              muted={!isRelevant && (isPreWon || isTerminal)}
            />
          );
        })}
      </div>
    </div>
  );
}

function WorkspaceCard({
  entry,
  highlighted,
  muted,
}: {
  entry: WorkspaceEntry;
  highlighted: boolean;
  muted: boolean;
}) {
  const Icon = entry.icon;
  return (
    <Link
      to={entry.to}
      data-testid={`implementation-entry-${entry.id}`}
      data-relevant={highlighted}
      className={cn(
        'group flex items-start gap-3 rounded-xl border p-4 transition-colors',
        highlighted
          ? 'border-brand-300 bg-brand-50/40 hover:bg-brand-50'
          : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/30',
        muted && 'opacity-60',
      )}
    >
      <div
        className={cn(
          'flex-shrink-0 h-9 w-9 rounded-lg flex items-center justify-center group-hover:bg-brand-100',
          highlighted ? 'bg-brand-100 text-brand-700' : 'bg-brand-50 text-brand-700',
        )}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-900 group-hover:text-brand-700">
          {entry.title}
        </p>
        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{entry.description}</p>
      </div>
      <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-brand-600 flex-shrink-0 mt-1" />
    </Link>
  );
}

// ─── Documents tab ─────────────────────────────────────────────────────────

interface DocumentsTabProps {
  customer: CustomerDetail;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

function DocumentsTab({ customer, onSuccess, onError }: DocumentsTabProps) {
  const [pending, setPending] = useState<'proposal' | 'sow' | null>(null);

  const triggerDownload = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
  };

  const generateProposal = async (): Promise<void> => {
    setPending('proposal');
    try {
      const body: ProposalExportBody = {
        customer: {
          name: customer.name,
          address: customer.customerAddress ?? undefined,
          contactName: customer.primaryContactName ?? undefined,
        },
        proposal: {
          title: `NetSuite Implementation Proposal — ${customer.name}`,
          date: new Date().toISOString().slice(0, 10),
          preparedBy: customer.salesOwner?.name ?? 'Sales team',
          summary:
            `Proposal prepared for **${customer.name}** outlining the scope, deliverables, ` +
            `timeline, and commercials of the proposed engagement.`,
          scope: ['NetSuite Financial Management', 'Inventory + integrations', 'Hypercare'],
          approach:
            '- Frame the current state in weeks 1-2.\n' +
            '- Build the new state in weeks 3-12.\n' +
            '- Land go-live in weeks 13-16.',
          deliverables: [
            { name: 'Solution Design Document', description: 'Configuration spec.' },
            { name: 'Cutover Runbook', description: 'Hour-by-hour go-live plan.' },
            { name: 'Training materials', description: 'Per-role guides + QRGs.' },
          ],
          timeline: [
            { phase: 'Frame', weeks: 2, description: 'Discovery + design sign-off.' },
            { phase: 'Build', weeks: 8, description: 'Configuration + integrations.' },
            { phase: 'Land', weeks: 6, description: 'UAT + go-live + hypercare.' },
          ],
          pricing: {
            lineItems: [
              { description: 'License (annual)', qty: 1, unitPrice: 48000, total: 48000 },
              { description: 'Users', qty: 10, unitPrice: 1200, total: 12000 },
              { description: 'Implementation services', qty: 1, unitPrice: 150000, total: 150000 },
            ],
            subtotal: 210_000,
            total: 210_000,
            currency: 'USD',
          },
          terms: '30% on signing, 40% on solution-design sign-off, 30% on go-live.',
        },
      };
      const blob = await exportsApi.proposal(body);
      triggerDownload(blob, `${customer.name} — Proposal.pdf`);
      onSuccess('Proposal PDF generated');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Proposal generation failed');
    } finally {
      setPending(null);
    }
  };

  const generateSow = async (): Promise<void> => {
    setPending('sow');
    try {
      const body: SowExportBody = {
        customer: {
          name: customer.name,
          address: customer.customerAddress ?? undefined,
          contactName: customer.primaryContactName ?? undefined,
        },
        sow: {
          title: `NetSuite Implementation — Statement of Work`,
          effectiveDate: new Date().toISOString().slice(0, 10),
          projectOverview: `Statement of work for ${customer.name}'s NetSuite implementation engagement.`,
          inScope: ['Financials configuration', 'Inventory + integrations', '30-day hypercare'],
          outOfScope: ['Legacy system data archival', 'Out-of-spec custom developments'],
          deliverables: [
            { id: 'DLV-1', name: 'Solution Design Document', description: 'Configuration spec.', acceptanceCriteria: 'Signed off by client finance + ops leads.' },
            { id: 'DLV-2', name: 'Cutover Runbook', description: 'Go-live plan.', acceptanceCriteria: 'Dry-run executed with zero P1 issues.' },
            { id: 'DLV-3', name: 'Hypercare Handoff', description: 'Operating runbook.', acceptanceCriteria: 'Operator handoff checklist signed.' },
          ],
          milestones: [
            { name: 'Kickoff', targetDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), paymentPercent: 30 },
            { name: 'Solution Design sign-off', targetDate: new Date(Date.now() + 28 * 86_400_000).toISOString().slice(0, 10), paymentPercent: 20 },
            { name: 'UAT delivered', targetDate: new Date(Date.now() + 70 * 86_400_000).toISOString().slice(0, 10), paymentPercent: 20 },
            { name: 'Go-live', targetDate: new Date(Date.now() + 110 * 86_400_000).toISOString().slice(0, 10), paymentPercent: 20 },
            { name: 'Hypercare exit', targetDate: new Date(Date.now() + 140 * 86_400_000).toISOString().slice(0, 10), paymentPercent: 10 },
          ],
          assumptions: [
            'Client sponsor commits 4 hours per week.',
            'Data exports arrive by week 2 in agreed templates.',
          ],
          changeOrderProcess:
            'Changes affecting scope, timeline, or fees require a signed Change Order from both parties.',
          fees: {
            fixedFee: 150_000,
            currency: 'USD',
            paymentTerms: 'Net 30 from milestone sign-off.',
          },
          termAndTermination:
            'Effective from the Effective Date through Hypercare Exit. Either party may terminate for convenience with 30 days notice.',
          signatures: {
            firmSignatoryName: customer.salesOwner?.name ?? 'Managing Director',
            firmSignatoryTitle: 'Managing Director',
            customerSignatoryName: customer.primaryContactName ?? customer.name,
            customerSignatoryTitle: 'Chief Financial Officer',
          },
        },
      };
      const blob = await exportsApi.sow(body);
      triggerDownload(blob, `${customer.name} — SOW.pdf`);
      onSuccess('SOW PDF generated');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'SOW generation failed');
    } finally {
      setPending(null);
    }
  };

  const catalogQuery = useQuery({
    queryKey: ['exports-catalog'],
    queryFn: () => exportsApi.catalog(),
    staleTime: 5 * 60 * 1000,
  });

  // Phase 54.2 — track which doc id is mid-generation for any of the
  // four wired generators (proposal, sow, kickoff-deck, business-process-document).
  const [genericPending, setGenericPending] = useState<string | null>(null);

  const handleGenerate = async (docId: string): Promise<void> => {
    if (docId === 'proposal') {
      void generateProposal();
      return;
    }
    if (docId === 'sow') {
      void generateSow();
      return;
    }
    // Generic generator dispatch — Phase 54.2 wires kickoff-deck and
    // business-process-document; new entries flip from coming-soon →
    // available as more generators are exposed.
    setGenericPending(docId);
    try {
      const blob = await exportsApi.generate(docId, customer.id);
      const docDef = catalogQuery.data?.documents.find((d) => d.id === docId);
      const label = docDef?.name ?? docId;
      triggerDownload(blob, `${customer.name} — ${label}.pdf`);
      onSuccess(`${label} PDF generated`);
    } catch (err) {
      onError(err instanceof Error ? err.message : `${docId} generation failed`);
    } finally {
      setGenericPending(null);
    }
  };

  const pendingDocId: string | null =
    pending === 'proposal'
      ? 'proposal'
      : pending === 'sow'
        ? 'sow'
        : genericPending;

  const allDocs = catalogQuery.data?.documents ?? [];
  const currentStageDocs = allDocs.filter((d) => d.stage === customer.currentStage);

  // Phase 54.2 — pull real generated-document history. Customer.id ===
  // Engagement.id, so the existing /engagements/:id/documents listing
  // is the right source of truth.
  const historyQuery = useQuery({
    queryKey: ['customer-generated-documents', customer.id],
    queryFn: () => generatedDocumentsApi.list(customer.id),
  });

  return (
    <div className="space-y-4" data-testid="tab-documents">
      <section
        className="bg-white border border-slate-200 rounded-xl p-5"
        data-testid="documents-current-stage"
      >
        <header className="flex items-center gap-2 mb-1">
          <h2 className="text-sm font-semibold text-slate-900">
            For this stage — {stageDetail(customer.currentStage).label}
          </h2>
          <HelpTip
            testid="documents-current-stage-help"
            label="Why these documents?"
            body={`These are the documents typically produced during the ${stageDetail(customer.currentStage).label} stage. Documents not yet built will show a "Coming soon" badge.`}
          />
        </header>
        {catalogQuery.isLoading ? (
          <p className="text-sm text-slate-500" data-testid="documents-current-stage-loading">
            Loading catalog…
          </p>
        ) : currentStageDocs.length === 0 ? (
          <p
            className="text-sm text-slate-500 mt-2"
            data-testid="documents-current-stage-empty"
          >
            No documents are defined for this stage. Terminal stages (Lost, Churned, Renewed)
            and post-go-live stages without a doc template fall here for now.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            {currentStageDocs.map((doc) => (
              <DocumentCard
                key={doc.id}
                doc={doc}
                pendingDocId={pendingDocId}
                onGenerate={handleGenerate}
              />
            ))}
          </div>
        )}
      </section>

      <section
        className="bg-white border border-slate-200 rounded-xl p-5"
        data-testid="documents-history"
      >
        <header className="flex items-center gap-2 mb-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Previously generated for this customer
          </h2>
          <HelpTip
            testid="documents-history-help"
            label="Document history"
            body="Every document you've generated for this customer, newest first. Click a name to open the saved markdown, or export it in another format from there."
          />
        </header>
        {historyQuery.isLoading ? (
          <p className="text-sm text-slate-500" data-testid="documents-history-loading">
            Loading history…
          </p>
        ) : !historyQuery.data || historyQuery.data.length === 0 ? (
          <div
            className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center"
            data-testid="documents-history-empty"
          >
            <FileText className="h-6 w-6 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-900">No saved documents yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
              Documents appear here once you generate one from a template or the Implementation
              workspace. Direct PDF exports above also save to your machine.
            </p>
          </div>
        ) : (
          <ul
            className="divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-hidden"
            data-testid="documents-history-list"
          >
            {historyQuery.data.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50"
                data-testid={`documents-history-row-${d.id}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 truncate">{d.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {formatRelativeTime(d.updatedAt ?? d.createdAt)}
                  </p>
                </div>
                <a
                  href={generatedDocumentsApi.exportUrl(customer.id, d.id, 'pdf')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  Download PDF
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

interface DocumentCardProps {
  doc: DocumentDefinition;
  pendingDocId: string | null;
  onGenerate: (docId: string) => void;
}

function DocumentCard({ doc, pendingDocId, onGenerate }: DocumentCardProps) {
  const isAvailable = doc.status === 'available';
  const isPending = pendingDocId === doc.id;
  return (
    <div
      className={cn(
        'rounded-lg border p-3 flex items-start gap-3',
        isAvailable ? 'border-slate-200 bg-white' : 'border-slate-150 bg-slate-50',
      )}
      data-testid={`documents-card-${doc.id}`}
      data-doc-status={doc.status}
    >
      <FileText
        className={cn('h-4 w-4 mt-0.5 flex-shrink-0', isAvailable ? 'text-brand-600' : 'text-slate-400')}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p
            className={cn(
              'text-sm font-semibold',
              isAvailable ? 'text-slate-900' : 'text-slate-500',
            )}
          >
            {doc.name}
          </p>
          {!isAvailable && (
            <span
              className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500"
              data-testid={`documents-card-${doc.id}-badge`}
            >
              Coming soon
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{doc.description}</p>
        {isAvailable && (
          <button
            type="button"
            onClick={() => onGenerate(doc.id)}
            disabled={pendingDocId !== null}
            data-testid={`documents-card-${doc.id}-generate`}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {isPending ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            Generate PDF
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Activity tab ─────────────────────────────────────────────────────────

const ACTIVITY_TYPE_OPTIONS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'STAGE_TRANSITION', label: 'Stage transitions' },
  { key: 'OWNER_HANDOFF', label: 'Owner handoffs' },
  { key: 'CUSTOMER_EDITED', label: 'Edits' },
  { key: 'BRAND_PACK_INGESTED', label: 'Brand pack' },
];

function ActivityTab({ customerId }: { customerId: string }) {
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const activityQuery = useQuery({
    queryKey: ['customer-activity', customerId, typeFilter.join(',')],
    queryFn: () =>
      customersApi.activity(customerId, {
        types: typeFilter.length > 0 ? typeFilter : undefined,
        limit: 200,
      }),
  });

  const toggleType = (k: string): void => {
    setTypeFilter((prev) => (prev.includes(k) ? prev.filter((t) => t !== k) : [...prev, k]));
  };

  return (
    <div className="space-y-3" data-testid="tab-activity">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
          Filter
        </span>
        {ACTIVITY_TYPE_OPTIONS.map((opt) => {
          const active = typeFilter.includes(opt.key);
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => toggleType(opt.key)}
              data-testid={`activity-type-chip-${opt.key}`}
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors',
                active
                  ? 'bg-brand-50 text-brand-700 border-transparent'
                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300',
              )}
              aria-pressed={active}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {activityQuery.isLoading ? (
        <div className="text-sm text-slate-500 py-6 text-center bg-white border border-slate-200 rounded-xl">
          Loading activity…
        </div>
      ) : activityQuery.data && activityQuery.data.activities.length > 0 ? (
        <ul className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {activityQuery.data.activities.map((a) => (
            <ActivityRow key={a.id} activity={a} />
          ))}
        </ul>
      ) : (
        <div
          className="bg-white border border-slate-200 rounded-xl py-12 text-center"
          data-testid="activity-empty"
        >
          <ActivityIcon className="h-8 w-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No activity yet</p>
        </div>
      )}
    </div>
  );
}

function ActivityRow({ activity }: { activity: CustomerActivity }) {
  const isRollback = activity.isRollback;
  return (
    <li
      className={cn(
        'flex items-start gap-3 px-4 py-3',
        isRollback ? 'border-l-4 border-rose-400' : '',
      )}
      data-testid={`activity-row-${activity.id}`}
      data-rollback={isRollback}
    >
      <span
        className={cn(
          'inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold flex-shrink-0',
          isRollback ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600',
        )}
        aria-hidden="true"
      >
        {isRollback ? <Undo2 className="h-3.5 w-3.5" /> : ownerInitials(activity.actorName)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-900">{activity.summary}</p>
        <p className="text-xs text-slate-500 mt-0.5">
          {activity.actorName} · {formatRelativeTime(activity.createdAt)}
        </p>
      </div>
    </li>
  );
}

// ─── Settings tab ─────────────────────────────────────────────────────────

interface SettingsTabProps {
  customer: CustomerDetail;
  onSaved: (next: CustomerDetail) => void;
  onError: (msg: string) => void;
}

function SettingsTab({ customer, onSaved, onError }: SettingsTabProps) {
  const [form, setForm] = useState({
    customerName: customer.name,
    customerAddress: customer.customerAddress ?? '',
    primaryContactName: customer.primaryContactName ?? '',
    primaryContactEmail: customer.primaryContactEmail ?? '',
    primaryContactPhone: customer.primaryContactPhone ?? '',
    arr: customer.arr == null ? '' : String(customer.arr),
    salesOwnerUserId: customer.salesOwner?.id ?? '',
    projectLeadUserId: customer.projectLeadOwner?.id ?? '',
    csmUserId: customer.csmOwner?.id ?? '',
    arOwnerUserId: customer.arOwner?.id ?? '',
  });
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSaving(true);
    try {
      const patch: CustomerPatch = {
        customerName: form.customerName,
        customerAddress: form.customerAddress.trim() || null,
        primaryContactName: form.primaryContactName.trim() || null,
        primaryContactEmail: form.primaryContactEmail.trim() || null,
        primaryContactPhone: form.primaryContactPhone.trim() || null,
        arr: form.arr.trim() === '' ? null : Number(form.arr),
        salesOwnerUserId: form.salesOwnerUserId.trim() || null,
        projectLeadUserId: form.projectLeadUserId.trim() || null,
        csmUserId: form.csmUserId.trim() || null,
        arOwnerUserId: form.arOwnerUserId.trim() || null,
      };
      const resp = await customersApi.update(customer.id, patch);
      onSaved(resp.customer);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const field = (
    name: keyof typeof form,
    label: string,
    type: 'text' | 'email' | 'number' = 'text',
    placeholder?: string,
  ): React.ReactElement => (
    <div>
      <label className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 block mb-1">
        {label}
      </label>
      <input
        type={type}
        name={name as string}
        value={form[name]}
        onChange={(e) => setForm((p) => ({ ...p, [name]: e.target.value }))}
        placeholder={placeholder}
        data-testid={`settings-field-${name}`}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200"
      />
    </div>
  );

  return (
    <form
      onSubmit={onSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 max-w-2xl"
      data-testid="tab-settings"
    >
      <div className="grid grid-cols-2 gap-4">
        {field('customerName', 'Customer name')}
        {field('customerAddress', 'Address')}
        {field('primaryContactName', 'Primary contact name')}
        {field('primaryContactEmail', 'Primary contact email', 'email')}
        {field('primaryContactPhone', 'Primary contact phone')}
        {field('arr', 'ARR (USD)', 'number', '25000')}
        {field('salesOwnerUserId', 'Sales owner (userId)', 'text', 'u-…')}
        {field('projectLeadUserId', 'Project lead (userId)', 'text', 'u-…')}
        {field('csmUserId', 'CSM (userId)', 'text', 'u-…')}
        {field('arOwnerUserId', 'AR owner (userId)', 'text', 'u-…')}
      </div>
      <p className="text-[11px] text-slate-500">
        Owner fields take a user id from your firm. Full user-picker UI lands in a follow-up.
      </p>
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          data-testid="settings-save"
          className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save changes
        </button>
      </div>
    </form>
  );
}

// Silence unused-effect import warnings — `useEffect` shipped to keep the
// page hook-friendly for future polish (e.g. refetch on focus).
void useEffect;
void useMemo;
void STAGE_DETAILS_ORDERED;
