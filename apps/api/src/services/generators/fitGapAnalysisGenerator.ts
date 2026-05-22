/**
 * Fit-Gap Analysis generator (Pack S — Component 2).
 *
 * Cross-platform — classifies the engagement requirements against the
 * platform's out-of-the-box capability: FIT (standard configuration),
 * PARTIAL (standard plus minor adjustment), or GAP (needs custom build).
 * The licensed module set anchors the fit baseline; the gap register is
 * populated by the consultant from the requirements / BRD.
 */

export interface FitGapAnalysisInput {
  clientName: string;
  adaptorName?: string;
  licenseEdition?: string | null;
  licenseModules?: ReadonlyArray<string>;
  /** TEXT kickoff.mandate.targetGoLiveDate. */
  targetGoLiveDate?: string | null;
}

export interface FitGapAnalysisOutput {
  markdown: string;
}

export function generateFitGapAnalysis(
  input: FitGapAnalysisInput,
): FitGapAnalysisOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';
  const edition = input.licenseEdition?.trim().length
    ? input.licenseEdition.trim()
    : '_[ASSIGN edition]_';
  const modules = (input.licenseModules ?? []).filter(
    (m) => typeof m === 'string' && m.trim().length > 0,
  );
  const fitTable =
    modules.length > 0
      ? modules
          .map(
            (m) =>
              `| ${m.trim()} | _[CONFIRM FIT / PARTIAL / GAP]_ | _[ASSIGN — standard capability covering this module]_ |`,
          )
          .join('\n')
      : '| _[ASSIGN module]_ | _[CONFIRM FIT / PARTIAL / GAP]_ | _[ASSIGN]_ |';
  const goLive = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN go-live date]_';

  const markdown = [
    `# Fit-Gap Analysis — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Edition:** ${edition}  `,
    `**Target go-live:** ${goLive}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Method',
    '',
    `Each requirement gathered for the ${input.clientName} implementation is classified ` +
      `against the out-of-the-box capability of ${platformLabel}:`,
    '',
    '- **FIT** — met by standard configuration; no custom build.',
    '- **PARTIAL** — met by standard configuration plus a minor adjustment ' +
      '(a custom field, a saved search, a small workflow tweak).',
    '- **GAP** — not met by standard capability; needs a custom build, an ' +
      'integration, or a process change.',
    '',
    'FIT items carry no custom-build effort. PARTIAL and GAP items flow into the ' +
      'Solution Design and the build estimate.',
    '',
    '## 2. Fit Baseline — Licensed Modules',
    '',
    'The modules below are the licensed footprint. Each is the standard-capability ' +
      'anchor for the requirements in its area.',
    '',
    '| Module / Workstream | Classification | Standard Capability |',
    '|---------------------|----------------|---------------------|',
    fitTable,
    '',
    '## 3. Gap Register',
    '',
    'Every requirement classified PARTIAL or GAP is recorded here with the proposed ' +
      'approach and a rough effort band. Populate from the requirements gathered during ' +
      'discovery / the Business Process Document.',
    '',
    '| # | Requirement | Classification | Proposed Approach | Effort (S/M/L) |',
    '|---|-------------|----------------|-------------------|----------------|',
    '| 1 | _[ASSIGN requirement]_ | _[CONFIRM PARTIAL / GAP]_ | _[ASSIGN approach]_ | _[ASSIGN]_ |',
    '| 2 | _[ASSIGN requirement]_ | _[CONFIRM PARTIAL / GAP]_ | _[ASSIGN approach]_ | _[ASSIGN]_ |',
    '| 3 | _[ASSIGN requirement]_ | _[CONFIRM PARTIAL / GAP]_ | _[ASSIGN approach]_ | _[ASSIGN]_ |',
    '',
    '_Add a row per PARTIAL / GAP requirement. Record "no gaps identified" if every ' +
      'requirement is a FIT._',
    '',
    '## 4. Customisation Summary',
    '',
    '- **Total requirements assessed:** _[ASSIGN]_',
    '- **FIT:** _[ASSIGN]_   **PARTIAL:** _[ASSIGN]_   **GAP:** _[ASSIGN]_',
    '- **Estimated custom-build effort:** _[ASSIGN]_',
    '',
    'A high GAP count is a signal to revisit scope, the process design, or the ' +
      'edition before the build begins.',
    '',
    '## 5. Recommendation',
    '',
    '_[ASSIGN — summarise whether the requirements are well-matched to the platform, ' +
      'call out the highest-risk gaps, and state whether any gap should be re-scoped or ' +
      'deferred to a later phase.]_',
    '',
  ].join('\n');

  return { markdown };
}
