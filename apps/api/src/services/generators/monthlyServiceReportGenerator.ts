/**
 * Monthly Service Report generator (Pack L — Component 2).
 *
 * Cross-platform — the monthly report sent to the customer: ticket
 * volume, SLA performance against target, system uptime, and trends.
 * Ticket and uptime figures come from the support system, so those
 * cells render as _[ASSIGN]_ for the service manager to complete.
 */

export interface MonthlyServiceReportInput {
  clientName: string;
  adaptorName?: string;
}

export interface MonthlyServiceReportOutput {
  markdown: string;
}

export function generateMonthlyServiceReport(
  input: MonthlyServiceReportInput,
): MonthlyServiceReportOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';

  const markdown = [
    `# Monthly Service Report — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Reporting month:** _[ASSIGN month]_  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Summary',
    '',
    '_[ASSIGN — two or three sentences the customer can read quickly: overall service ' +
      'health this month, whether SLA targets were met, and anything notable.]_',
    '',
    '## 2. Ticket Volume',
    '',
    'Tickets handled this month, by severity. Figures from the support system.',
    '',
    '| Severity | Logged | Resolved | Open at Month-End |',
    '|----------|--------|----------|-------------------|',
    '| S1 | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| S2 | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| S3 | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| S4 | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '| **Total** | _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '',
    '## 3. SLA Performance',
    '',
    'Response and resolution performance against the targets in the SLA Agreement.',
    '',
    '| Severity | Target Met (Response) | Target Met (Resolution) |',
    '|----------|-----------------------|-------------------------|',
    '| S1 | _[ASSIGN %]_ | _[ASSIGN %]_ |',
    '| S2 | _[ASSIGN %]_ | _[ASSIGN %]_ |',
    '| S3 | _[ASSIGN %]_ | _[ASSIGN %]_ |',
    '| S4 | _[ASSIGN %]_ | _[ASSIGN %]_ |',
    '',
    'Any target missed is explained in section 5.',
    '',
    '## 4. System Uptime',
    '',
    '- **Uptime this month:** _[ASSIGN %]_ (target: _[ASSIGN %]_)',
    '- **Unplanned incidents:** _[ASSIGN]_',
    '- **Planned maintenance windows:** _[ASSIGN]_',
    '',
    '## 5. Notable Items & Trends',
    '',
    '- _[ASSIGN — recurring issues, root causes, anything the customer should know, ' +
      'or record "nothing notable this month"]_',
    '',
    '## 6. Recommendations & Next Month',
    '',
    '- _[ASSIGN — suggested actions, upcoming maintenance, or focus areas for the ' +
      'coming month]_',
    '',
  ].join('\n');

  return { markdown };
}
