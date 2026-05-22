/**
 * Phase 66 — capabilityStatementGenerator tests.
 */
import { describe, it, expect } from 'vitest';
import { generateCapabilityStatement } from '../../../src/services/generators/capabilityStatementGenerator.js';

describe('generateCapabilityStatement', () => {
  it('full input returns markdown with the document heading and every section heading', () => {
    const { markdown } = generateCapabilityStatement({
      clientName: 'Acme Corp',
      adaptorName: 'NetSuite',
    });

    expect(markdown).toContain('# Capability Statement');
    expect(markdown).toContain('Acme Corp');
    expect(markdown).toContain('NetSuite');
    expect(markdown).toContain('## Who We Are');
    expect(markdown).toContain('## What We Do');
    expect(markdown).toContain('## How We Work');
    expect(markdown).toContain('## Why Clients Choose Us');
    expect(markdown).toContain('## Track Record');
    expect(markdown).toContain('## Get in Touch');
  });

  it('minimal input (clientName only) returns valid markdown and does not throw', () => {
    expect(() => generateCapabilityStatement({ clientName: 'Minimal Co' })).not.toThrow();

    const { markdown } = generateCapabilityStatement({ clientName: 'Minimal Co' });

    expect(markdown).toContain('# Capability Statement');
    expect(markdown).toContain('Minimal Co');
    expect(markdown).toContain('## Who We Are');
    expect(markdown).toContain('## Get in Touch');
    expect(markdown).toContain('leading ERP platforms');
  });
});
