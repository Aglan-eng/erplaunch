/**
 * Hypercare Exit Report generator (Pack X — Component 7).
 *
 * Cross-platform — the end-of-hypercare report: confirms whether each
 * exit criterion was met, summarises incidents + resolutions across the
 * hypercare window, lists residual open items, and records the formal
 * readiness sign-off for transition to steady-state support.
 *
 * Incident counts come from the per-workstream defect log, not survey
 * answers — those cells render as _[ASSIGN]_ for the hypercare lead to
 * complete from Documentation/Defect_Log_Template.md before sign-off.
 */

import { parseExitCriteria, DEFAULT_EXIT_CRITERIA } from './hypercareHelpers.js';

export interface HypercareExitReportInput {
  clientName: string;
  adaptorName?: string;
  /** TEXT hypercare.team.hypercareLeadName. */
  hypercareLeadName?: string | null;
  /** TEXT hypercare.team.sustainmentOwner. */
  sustainmentOwner?: string | null;
  /** NUMBER hypercare.sla.hypercareDurationDays (default 30). */
  hypercareDurationDays?: number;
  /** TEXTAREA hypercare.cadence.hypercareExitCriteria. */
  hypercareExitCriteria?: string | null;
  /** TEXT kickoff.mandate.targetGoLiveDate — drives the window dates. */
  targetGoLiveDate?: string | null;
}

export interface HypercareExitReportOutput {
  markdown: string;
}

function addDays(goLiveRaw: string | null | undefined, days: number): string {
  if (!goLiveRaw) return `_[ASSIGN — go-live + ${days} days]_`;
  const m = goLiveRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return goLiveRaw;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return goLiveRaw;
  d.setUTCDate(d.getUTCDate() + days);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function generateHypercareExitReport(
  input: HypercareExitReportInput,
): HypercareExitReportOutput {
  const platform = (input.adaptorName ?? '').toString();
  const platformLabel = platform.length > 0 ? platform : 'ERP';
  const durationDays =
    typeof input.hypercareDurationDays === 'number' && input.hypercareDurationDays > 0
      ? input.hypercareDurationDays
      : 30;
  const lead = input.hypercareLeadName?.trim().length
    ? input.hypercareLeadName.trim()
    : '_[ASSIGN hypercare lead]_';
  const sustainment = input.sustainmentOwner?.trim().length
    ? input.sustainmentOwner.trim()
    : '_[ASSIGN sustainment owner]_';
  const goLiveDate = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN go-live date]_';
  const exitDate = addDays(input.targetGoLiveDate, durationDays);

  const consultantCriteria = parseExitCriteria(
    (input.hypercareExitCriteria ?? '').toString(),
  );
  const criteria =
    consultantCriteria.length > 0 ? consultantCriteria : [...DEFAULT_EXIT_CRITERIA];
  const criteriaTable = criteria
    .map((c) => `| ${c} | _[CONFIRM Met / Not Met]_ | _[ASSIGN evidence]_ |`)
    .join('\n');

  const markdown = [
    `# Hypercare Exit Report — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Hypercare Window:** ${goLiveDate} (go-live) → ${exitDate} (T+${durationDays})  `,
    `**Hypercare Lead:** ${lead}  `,
    `**Sustainment Owner:** ${sustainment}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Executive Summary',
    '',
    `Hypercare for the ${platformLabel} go-live ran for ${durationDays} days, from ` +
      `${goLiveDate} to ${exitDate}. This report confirms whether the agreed exit ` +
      'criteria were met, summarises incident volume and resolution across the window, ' +
      'and records the formal readiness decision for transition to steady-state support.',
    '',
    '**Readiness recommendation:** _[CONFIRM — Exit approved / Exit deferred]_. ' +
      'Hypercare may only exit when every exit criterion below is Met and no S1 or S2 ' +
      'incident remains open.',
    '',
    '## 2. Exit Criteria Assessment',
    '',
    'Each criterion is the agreed bar for leaving hypercare. The hypercare lead marks ' +
      'each Met or Not Met and attaches evidence before sign-off.',
    '',
    '| Exit Criterion | Status | Evidence |',
    '|----------------|--------|----------|',
    criteriaTable,
    '',
    '## 3. Incident Summary',
    '',
    'Counts are drawn from the per-workstream defect log ' +
      '(`Documentation/Defect_Log_Template.md`) across the full hypercare window. ' +
      'The hypercare lead completes the figures below before sign-off.',
    '',
    '| Severity | Logged | Resolved | Open at Exit |',
    '|----------|--------|----------|--------------|',
    '| S1 — Production halted | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| S2 — Major impaired | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| S3 — Minor / single-user | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| S4 — Cosmetic / enhancement | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| **Total** | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '',
    '**Mean time to resolution (S1/S2):** _[ASSIGN]_. ' +
      '**Backlog trend (week 1 → final week):** _[ASSIGN]_.',
    '',
    '## 4. Residual Open Items',
    '',
    'Every item still open at exit transfers to the sustainment owner with an agreed ' +
      'target date. Any S1 or S2 item open here blocks hypercare exit until resolved or ' +
      'formally waived by the sponsor.',
    '',
    '- _[ASSIGN — list each open item: ID, severity, owner, target date, or record "none"]_',
    '',
    '## 5. Transition to Steady-State Support',
    '',
    `From the exit date, incidents route to the sustainment owner (${sustainment}) under ` +
      'the standing support contract — not the hypercare team. The knowledge transfer, ' +
      'ticket-category mapping, and artefact handover are detailed in the Transition To ' +
      'Support Plan, which must be complete before this report is signed.',
    '',
    '## 6. Sign-Off',
    '',
    'Hypercare is formally closed only when all three parties sign below.',
    '',
    '| Role | Name | Signature | Date |',
    '|------|------|-----------|------|',
    `| Hypercare Lead | ${lead} | | |`,
    `| Sustainment Owner | ${sustainment} | | |`,
    '| Project Sponsor | _[ASSIGN sponsor]_ | | |',
    '',
  ].join('\n');

  return { markdown };
}
