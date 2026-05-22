/**
 * SLA Agreement generator (Pack L — Component 1).
 *
 * Cross-platform — the service-level agreement governing ongoing
 * support after go-live: severity definitions, response and resolution
 * targets, the availability target, and the service-credit schedule.
 */

export interface SlaAgreementInput {
  clientName: string;
  adaptorName?: string;
  licenseEdition?: string | null;
  /** TEXT kickoff.mandate.targetGoLiveDate — anchors the service-start date. */
  targetGoLiveDate?: string | null;
}

export interface SlaAgreementOutput {
  markdown: string;
}

export function generateSlaAgreement(input: SlaAgreementInput): SlaAgreementOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';
  const edition = input.licenseEdition?.trim().length
    ? input.licenseEdition.trim()
    : '_[ASSIGN edition]_';
  const startDate = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN service-start date]_';

  const markdown = [
    `# Service-Level Agreement — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Edition:** ${edition}  `,
    `**Service start:** ${startDate}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Purpose & Term',
    '',
    `This agreement governs the ongoing support of the ${platformLabel} solution for ` +
      `${input.clientName} once it is live. It defines how quickly issues are ` +
      'responded to and resolved, the availability the customer can expect, and the ' +
      'credits that apply if a target is missed.',
    '',
    '**Term:** _[ASSIGN — e.g. 12 months from the service-start date, auto-renewing]_.',
    '',
    '## 2. Scope of Support',
    '',
    'Support under this agreement covers: incident diagnosis and resolution, ' +
      'how-to guidance for configured functionality, and minor configuration ' +
      'adjustments. It does not cover new development, training beyond the agreed ' +
      'allowance, or third-party products — see section 7.',
    '',
    '## 3. Severity Definitions',
    '',
    '| Severity | Definition | Example |',
    '|----------|------------|---------|',
    '| **S1** | Production halted — no workaround | The whole system is unavailable |',
    '| **S2** | Major function impaired | A core process cannot complete |',
    '| **S3** | Minor issue — workaround exists | A single user or report affected |',
    '| **S4** | Cosmetic or enhancement request | A label is wrong; a "nice to have" |',
    '',
    '## 4. Response & Resolution Targets',
    '',
    'Response = time to acknowledge and begin work. Resolution = time to a fix or an ' +
      'accepted workaround. Targets are measured within supported hours (section 5).',
    '',
    '| Severity | Response Target | Resolution Target |',
    '|----------|-----------------|-------------------|',
    '| S1 | _[ASSIGN — e.g. 1 hour]_ | _[ASSIGN — e.g. same business day]_ |',
    '| S2 | _[ASSIGN — e.g. 4 hours]_ | _[ASSIGN — e.g. 2 business days]_ |',
    '| S3 | _[ASSIGN — e.g. 1 business day]_ | _[ASSIGN — e.g. 5 business days]_ |',
    '| S4 | _[ASSIGN — e.g. 3 business days]_ | _[ASSIGN — next scheduled release]_ |',
    '',
    '## 5. Availability & Supported Hours',
    '',
    '- **Uptime target:** _[ASSIGN — e.g. 99.5% measured monthly]_',
    '- **Supported hours:** _[ASSIGN — e.g. 09:00–17:00, business days, customer timezone]_',
    '- **Planned maintenance:** notified at least _[ASSIGN]_ in advance; excluded from ' +
      'the uptime calculation.',
    '',
    '## 6. Service Credits',
    '',
    'If a target below is missed, the credit shown applies against the next invoice. ' +
      'Credits are the agreed remedy for a missed target.',
    '',
    '| Missed Target | Service Credit |',
    '|---------------|----------------|',
    '| Uptime below target in a month | _[ASSIGN — e.g. 5% of monthly fee]_ |',
    '| Repeated S1 response breaches | _[ASSIGN]_ |',
    '| _[ASSIGN — add further credit triggers]_ | _[ASSIGN]_ |',
    '',
    '## 7. Exclusions',
    '',
    '- New development, custom builds, and net-new integrations.',
    '- Issues caused by customer changes made outside the agreed change process.',
    '- Third-party products and their outages.',
    '- Training beyond the allowance in the support contract.',
    '- _[ASSIGN — add engagement-specific exclusions]_',
    '',
    '## 8. Sign-Off',
    '',
    '| Role | Name | Signature | Date |',
    '|------|------|-----------|------|',
    '| Customer Sponsor | _[ASSIGN]_ | | |',
    '| Service Provider | _[ASSIGN]_ | | |',
    '',
  ].join('\n');

  return { markdown };
}
