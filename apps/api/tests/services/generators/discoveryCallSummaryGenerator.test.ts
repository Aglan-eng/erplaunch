/**
 * Phase 66 — discoveryCallSummaryGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateDiscoveryCallSummary } from '../../../src/services/generators/discoveryCallSummaryGenerator.js';

describe('generateDiscoveryCallSummary', () => {
  it('full input returns markdown with client name, heading, and all seven section headings', () => {
    const { markdown } = generateDiscoveryCallSummary({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
      attendees: [
        { name: 'Alice', role: 'CFO' },
        { name: 'Bob', role: 'IT Lead' },
      ],
    });

    expect(markdown).toContain('# Discovery Call Summary — Acme Corp');
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('## 1. Attendees');
    expect(markdown).toContain('## 2. Background');
    expect(markdown).toContain('## 3. Current Situation & Pain Points');
    expect(markdown).toContain('## 4. Goals & Desired Outcomes');
    expect(markdown).toContain('## 5. Discussion Notes');
    expect(markdown).toContain('## 6. Next Steps');
    expect(markdown).toContain('## 7. Open Questions');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateDiscoveryCallSummary({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateDiscoveryCallSummary({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Discovery Call Summary — Minimal Co');
    expect(markdown).toContain('## 1. Attendees');
    expect(markdown).toContain('## 7. Open Questions');
    expect(markdown).toContain('_[ASSIGN attendee]_');
  });

  it('attendees array of two produces two attendee rows', () => {
    const { markdown } = generateDiscoveryCallSummary({
      clientName: 'Acme Corp',
      attendees: [
        { name: 'Alice', role: 'CFO' },
        { name: 'Bob', role: 'IT Lead' },
      ],
    });

    const attendeeRows = markdown
      .split('\n')
      .filter((line) => line.startsWith('| ') && (line.includes('Alice') || line.includes('Bob')));

    expect(attendeeRows).toHaveLength(2);
    expect(attendeeRows[0]).toContain('Alice');
    expect(attendeeRows[0]).toContain('CFO');
    expect(attendeeRows[1]).toContain('Bob');
    expect(attendeeRows[1]).toContain('IT Lead');
  });
});
