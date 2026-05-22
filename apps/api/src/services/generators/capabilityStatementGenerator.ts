/**
 * Capability Statement generator (Pack Q — Component 1).
 *
 * Firm-facing — a one-page summary of the consulting firm's capability,
 * lightly tailored to the prospect it is prepared for. Used at the Lead
 * and Qualified stages for cold introductions and qualified follow-ups.
 */

export interface CapabilityStatementInput {
  clientName: string;
  adaptorName?: string;
}

export interface CapabilityStatementOutput {
  markdown: string;
}

export function generateCapabilityStatement(
  input: CapabilityStatementInput,
): CapabilityStatementOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'leading ERP platforms';

  const markdown = [
    '# Capability Statement',
    '',
    `**Prepared for:** ${input.clientName}  `,
    `**Date:** ${new Date().toLocaleDateString()}`,
    '',
    '## Who We Are',
    '',
    '_[ASSIGN — two or three sentences introducing the firm: who you are, how long ' +
      'you have been doing this, and the kind of clients you serve.]_',
    '',
    '## What We Do',
    '',
    `We specialise in ${platformLabel} implementations — from first scoping through ` +
      'go-live and ongoing support. _[ASSIGN — name the specific services and ' +
      'industries you focus on.]_',
    '',
    '## How We Work',
    '',
    'Every engagement follows a structured lifecycle, so the client always knows what ' +
      'stage they are at and what comes next:',
    '',
    '1. **Discovery** — understand the business and gather requirements.',
    '2. **Scoping & Design** — agree what will be built and how.',
    '3. **Build** — configure the solution against the agreed design.',
    '4. **Testing** — prove it works with the people who will use it.',
    '5. **Go-Live** — cut over to the new system with a clear runbook.',
    '6. **Hypercare & Support** — close support after go-live, then steady-state.',
    '',
    '## Why Clients Choose Us',
    '',
    '- _[ASSIGN — differentiator, e.g. depth of platform expertise]_',
    '- _[ASSIGN — differentiator, e.g. fixed-scope delivery]_',
    '- _[ASSIGN — differentiator, e.g. industry track record]_',
    '',
    '## Track Record',
    '',
    '_[ASSIGN — a few representative engagements or outcomes: client type, scope, ' +
      'result. Keep it to figures you can stand behind.]_',
    '',
    '## Get in Touch',
    '',
    '_[ASSIGN — contact name, email, phone, website.]_',
    '',
  ].join('\n');

  return { markdown };
}
