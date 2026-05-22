/**
 * Scope Document generator (Pack S — Component 1).
 *
 * Cross-platform — the scope baseline for the engagement: what will be
 * built (the licensed module set), what is explicitly excluded, the
 * assumptions the plan rests on, and the change-order process that
 * governs any deviation.
 */

export interface ScopeDocumentInput {
  clientName: string;
  adaptorName?: string;
  licenseEdition?: string | null;
  licenseModules?: ReadonlyArray<string>;
  /** TEXTAREA stabilization.governance.changeRequestProcess. */
  changeRequestProcess?: string | null;
  /** TEXT/TEXTAREA kickoff.mandate.successCriteria. */
  successCriteria?: string | null;
  /** TEXT kickoff.mandate.targetGoLiveDate. */
  targetGoLiveDate?: string | null;
}

export interface ScopeDocumentOutput {
  markdown: string;
}

export function generateScopeDocument(input: ScopeDocumentInput): ScopeDocumentOutput {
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
  const inScopeTable =
    modules.length > 0
      ? modules
          .map((m) => `| ${m.trim()} | In scope | Configured + tested this engagement |`)
          .join('\n')
      : '| _[ASSIGN module]_ | In scope | _[ASSIGN]_ |';
  const goLive = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN go-live date]_';
  const changeProcess = input.changeRequestProcess?.trim().length
    ? input.changeRequestProcess.trim()
    : [
        'No custom change-request process was recorded for this engagement, so the ',
        'standard process applies: (1) the requesting party submits the change in ',
        'writing; (2) the delivery lead assesses impact on schedule, cost, and effort ',
        'within three business days; (3) both parties approve the revised scope, ',
        'schedule, and cost in writing before any work begins; (4) approved changes ',
        'are appended to this document as a numbered change order.',
      ].join('');
  const successBlock = input.successCriteria?.trim().length
    ? input.successCriteria.trim()
    : '_[ASSIGN — reference the success criteria agreed at kickoff]_';

  const markdown = [
    `# Scope Document — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Edition:** ${edition}  `,
    `**Target go-live:** ${goLive}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Purpose',
    '',
    `This document is the agreed scope baseline for the ${platformLabel} implementation ` +
      `at ${input.clientName}. It defines what will be delivered, what is explicitly ` +
      'excluded, the assumptions the plan depends on, and the change-order process that ' +
      'governs any deviation. Anything not listed as in scope below is out of scope.',
    '',
    '## 2. In Scope',
    '',
    'The modules below are covered by the engagement — each is configured, documented, ' +
      'and tested before go-live.',
    '',
    '| Module / Workstream | Status | Notes |',
    '|---------------------|--------|-------|',
    inScopeTable,
    '',
    '## 3. Out of Scope',
    '',
    'The following are explicitly excluded. Any of these can be added later through the ' +
      'change-order process in section 5.',
    '',
    '- Custom development beyond the modules listed in section 2',
    '- Data migration of records older than the agreed historical cutoff',
    '- Third-party integrations not named in the integration scope',
    '- Training sessions beyond the agreed count',
    '- _[ASSIGN — list any client-specific exclusions agreed during scoping]_',
    '',
    '## 4. Assumptions & Dependencies',
    '',
    '- The client provides timely access to data, systems, and decision-makers.',
    '- The client nominates process owners empowered to sign off on configuration.',
    '- Source data is supplied in the agreed format by the agreed date.',
    '- Third-party vendors provide integration endpoints and credentials on schedule.',
    '- _[ASSIGN — add engagement-specific assumptions]_',
    '',
    '## 5. Change-Order Process',
    '',
    changeProcess,
    '',
    '## 6. Acceptance',
    '',
    'The engagement is measured against the success criteria agreed at kickoff:',
    '',
    successBlock,
    '',
    'This scope document is accepted when signed by the project sponsor and the delivery ' +
      'lead. Approved change orders are appended below as they are agreed.',
    '',
    '| Role | Name | Signature | Date |',
    '|------|------|-----------|------|',
    '| Project Sponsor | _[ASSIGN]_ | | |',
    '| Delivery Lead | _[ASSIGN]_ | | |',
    '',
  ].join('\n');

  return { markdown };
}
