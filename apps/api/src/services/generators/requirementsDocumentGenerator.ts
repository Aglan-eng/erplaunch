/**
 * Requirements Document generator (Pack D — Component 1).
 *
 * Cross-platform — captures the functional and non-functional
 * requirements gathered during Discovery. The licensed module set
 * drives one functional-requirements table per module; the document
 * is the baseline the Solution Design and UAT trace back to.
 */

export interface RequirementsDocumentInput {
  clientName: string;
  adaptorName?: string;
  licenseEdition?: string | null;
  licenseModules?: ReadonlyArray<string>;
  /** TEXT kickoff.mandate.targetGoLiveDate. */
  targetGoLiveDate?: string | null;
}

export interface RequirementsDocumentOutput {
  markdown: string;
}

export function generateRequirementsDocument(
  input: RequirementsDocumentInput,
): RequirementsDocumentOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';
  const edition = input.licenseEdition?.trim().length
    ? input.licenseEdition.trim()
    : '_[ASSIGN edition]_';
  const goLive = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN go-live date]_';
  const modules = (input.licenseModules ?? []).filter(
    (m) => typeof m === 'string' && m.trim().length > 0,
  );
  const moduleList =
    modules.length > 0 ? modules.map((m) => m.trim()) : ['_[ASSIGN module]_'];

  const functionalSections = moduleList
    .map((m, i) =>
      [
        `### 4.${i + 1} ${m}`,
        '',
        '| Ref | Requirement | Priority | Source |',
        '|-----|-------------|----------|--------|',
        `| FR-${i + 1}.1 | _[ASSIGN requirement]_ | _[CONFIRM Must / Should / Could]_ | _[ASSIGN]_ |`,
        `| FR-${i + 1}.2 | _[ASSIGN requirement]_ | _[CONFIRM Must / Should / Could]_ | _[ASSIGN]_ |`,
        '',
      ].join('\n'),
    )
    .join('\n');

  const markdown = [
    `# Requirements Document — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Edition:** ${edition}  `,
    `**Target go-live:** ${goLive}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Purpose',
    '',
    `This document captures what the ${platformLabel} solution must do for ` +
      `${input.clientName}, as gathered during Discovery. It is the agreed baseline ` +
      'that the Solution Design builds against and that UAT traces back to. A ' +
      'requirement not recorded here is not in the build.',
    '',
    '## 2. How Requirements Are Prioritised',
    '',
    'Each requirement carries a MoSCoW priority:',
    '',
    '- **Must** — the solution cannot go live without it.',
    '- **Should** — important, but go-live can proceed without it if necessary.',
    '- **Could** — desirable; included only if time and budget allow.',
    "- **Won't (this phase)** — explicitly deferred to a later phase.",
    '',
    '## 3. Scope of This Document',
    '',
    'Section 4 records functional requirements — what the system must do — organised ' +
      'per module. Section 5 records non-functional requirements — how well the system ' +
      'must do it. Both are needed before the Solution Design begins.',
    '',
    '## 4. Functional Requirements',
    '',
    functionalSections,
    '## 5. Non-Functional Requirements',
    '',
    'How well the solution must perform, independent of any single feature.',
    '',
    '| Category | Requirement | Target |',
    '|----------|-------------|--------|',
    '| Performance | _[ASSIGN — e.g. key transactions complete within N seconds]_ | _[ASSIGN]_ |',
    '| Availability | _[ASSIGN — expected uptime / supported hours]_ | _[ASSIGN]_ |',
    '| Security | _[ASSIGN — access control, authentication, audit needs]_ | _[ASSIGN]_ |',
    '| Data Retention | _[ASSIGN — how long records must be kept]_ | _[ASSIGN]_ |',
    '| Usability | _[ASSIGN — accessibility, language, device needs]_ | _[ASSIGN]_ |',
    '| Scalability | _[ASSIGN — expected growth in users / volume]_ | _[ASSIGN]_ |',
    '',
    '## 6. Assumptions & Constraints',
    '',
    '- Requirements are gathered from the process owners nominated at kickoff.',
    '- Anything not recorded here is out of scope until added via change order.',
    '- Regulatory and compliance requirements are confirmed with the client.',
    '- _[ASSIGN — add engagement-specific assumptions or constraints]_',
    '',
    '## 7. Traceability',
    '',
    'Every requirement above is carried into the Solution Design (how it will be met) ' +
      'and into the UAT Test Plan (how it will be proven). The reference codes (FR-x.y) ' +
      'are the link — keep them stable once the document is signed off.',
    '',
    '## 8. Sign-Off',
    '',
    'The requirements baseline is accepted when signed by both parties.',
    '',
    '| Role | Name | Signature | Date |',
    '|------|------|-----------|------|',
    '| Project Sponsor | _[ASSIGN]_ | | |',
    '| Delivery Lead | _[ASSIGN]_ | | |',
    '',
  ].join('\n');

  return { markdown };
}
