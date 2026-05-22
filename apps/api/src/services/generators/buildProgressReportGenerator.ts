/**
 * Build Progress Report generator (Pack B — Component 2).
 *
 * Cross-platform — the weekly build-phase status update sent to the
 * customer sponsor: overall RAG status, progress per workstream, what
 * was completed, what is planned, blockers, and decisions the sponsor
 * needs to make. The licensed module set drives the per-workstream
 * progress table.
 */

export interface BuildProgressReportInput {
  clientName: string;
  adaptorName?: string;
  licenseModules?: ReadonlyArray<string>;
  /** TEXT kickoff.mandate.targetGoLiveDate. */
  targetGoLiveDate?: string | null;
}

export interface BuildProgressReportOutput {
  markdown: string;
}

export function generateBuildProgressReport(
  input: BuildProgressReportInput,
): BuildProgressReportOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';
  const goLive = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN go-live date]_';
  const modules = (input.licenseModules ?? []).filter(
    (m) => typeof m === 'string' && m.trim().length > 0,
  );
  const workstreamRows =
    modules.length > 0
      ? modules
          .map(
            (m) =>
              `| ${m.trim()} | _[CONFIRM On track / At risk / Blocked]_ | _[ASSIGN %]_ | _[ASSIGN]_ |`,
          )
          .join('\n')
      : '| _[ASSIGN workstream]_ | _[CONFIRM On track / At risk / Blocked]_ | _[ASSIGN %]_ | _[ASSIGN]_ |';

  const markdown = [
    `# Build Progress Report — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Reporting week:** _[ASSIGN week ending date]_  `,
    `**Target go-live:** ${goLive}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Summary',
    '',
    '_[ASSIGN — two or three sentences the sponsor can read in ten seconds: where the ' +
      'build stands this week and whether go-live is still on track.]_',
    '',
    '## 2. Overall Status',
    '',
    '- **RAG status:** _[CONFIRM Green / Amber / Red]_',
    '- **Build completion:** _[ASSIGN %]_',
    '- **Confidence in target go-live:** _[CONFIRM On track / At risk / Slipping]_',
    '',
    '## 3. Progress by Workstream',
    '',
    '| Workstream | Status | % Complete | Notes |',
    '|------------|--------|------------|-------|',
    workstreamRows,
    '',
    '## 4. Completed This Week',
    '',
    '- _[ASSIGN — list what was finished this week, or record "see workstream table"]_',
    '',
    '## 5. Planned for Next Week',
    '',
    '- _[ASSIGN — list the priorities for the coming week]_',
    '',
    '## 6. Blockers & Risks',
    '',
    'Anything slowing the build or threatening the go-live date. An empty table means ' +
      'no blockers this week.',
    '',
    '| Item | Impact | Owner | Needed By |',
    '|------|--------|-------|-----------|',
    '| _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '',
    '## 7. Decisions Needed from the Sponsor',
    '',
    'Decisions the build team is waiting on. Each one left open is a potential delay.',
    '',
    '- _[ASSIGN — list each decision needed, with the date it is needed by, or record ' +
      '"none this week"]_',
    '',
  ].join('\n');

  return { markdown };
}
