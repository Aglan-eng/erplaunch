/**
 * Discovery Call Summary generator (Pack Q — Component 2).
 *
 * Sales-facing — captures the notes, findings, and next steps from an
 * early sales conversation. Used at the Lead and Qualified stages after
 * the first and the qualifying calls. Attendee rows come from the
 * engagement members where available.
 */

export interface DiscoveryCallSummaryAttendee {
  name: string;
  role: string;
}

export interface DiscoveryCallSummaryInput {
  clientName: string;
  adaptorName?: string;
  attendees?: ReadonlyArray<DiscoveryCallSummaryAttendee>;
}

export interface DiscoveryCallSummaryOutput {
  markdown: string;
}

export function generateDiscoveryCallSummary(
  input: DiscoveryCallSummaryInput,
): DiscoveryCallSummaryOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';
  const attendees = (input.attendees ?? []).filter(
    (a) => a && typeof a.name === 'string' && a.name.trim().length > 0,
  );
  const attendeeRows =
    attendees.length > 0
      ? attendees
          .map((a) => `| ${a.name.trim()} | ${a.role?.trim() || '_[ASSIGN role]_'} |`)
          .join('\n')
      : '| _[ASSIGN attendee]_ | _[ASSIGN role]_ |';

  const markdown = [
    `# Discovery Call Summary — ${input.clientName}`,
    '',
    `**Prospect:** ${input.clientName}  `,
    `**Platform discussed:** ${platformLabel}  `,
    '**Call date:** _[ASSIGN call date]_  ',
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Attendees',
    '',
    '| Name | Role |',
    '|------|------|',
    attendeeRows,
    '',
    '## 2. Background',
    '',
    '_[ASSIGN — how the conversation came about and any context on the prospect: ' +
      'size, industry, current systems.]_',
    '',
    '## 3. Current Situation & Pain Points',
    '',
    '_[ASSIGN — what is not working today and why the prospect is looking at a ' +
      'change. Be specific — these are what the proposal will speak to.]_',
    '',
    '## 4. Goals & Desired Outcomes',
    '',
    '_[ASSIGN — what the prospect wants to achieve, and how they will judge success.]_',
    '',
    '## 5. Discussion Notes',
    '',
    '_[ASSIGN — other points raised: scope, timing, budget signals, decision ' +
      'process, competitors in the mix.]_',
    '',
    '## 6. Next Steps',
    '',
    '| Action | Owner | Due |',
    '|--------|-------|-----|',
    '| _[ASSIGN]_ | _[ASSIGN]_ | _[ASSIGN]_ |',
    '',
    '## 7. Open Questions',
    '',
    '- _[ASSIGN — anything still to confirm before a proposal can be prepared.]_',
    '',
  ].join('\n');

  return { markdown };
}
