/**
 * Phase 77.1 — BANT qualification scoring + band tests.
 */
import { describe, it, expect } from 'vitest';
import {
  computeQualScore,
  qualBand,
} from '../../../src/services/customer/qualification.js';

describe('computeQualScore', () => {
  it('returns 0 when every field is null', () => {
    expect(
      computeQualScore({
        bantBudget: null,
        bantAuthority: null,
        bantNeed: null,
        bantTimeline: null,
      }),
    ).toBe(0);
  });

  it('returns 0 when every field is UNKNOWN', () => {
    expect(
      computeQualScore({
        bantBudget: 'UNKNOWN',
        bantAuthority: 'UNKNOWN',
        bantNeed: 'UNKNOWN',
        bantTimeline: 'UNKNOWN',
      }),
    ).toBe(0);
  });

  it('returns 100 for the fully-qualified case', () => {
    expect(
      computeQualScore({
        bantBudget: 'CONFIRMED',
        bantAuthority: 'DECISION_MAKER',
        bantNeed: 'CRITICAL',
        bantTimeline: 'WITHIN_3M',
      }),
    ).toBe(100);
  });

  it('sums mid-tier choices correctly (12+15+15+15 = 57)', () => {
    expect(
      computeQualScore({
        bantBudget: 'ESTIMATED',
        bantAuthority: 'INFLUENCER',
        bantNeed: 'IMPORTANT',
        bantTimeline: 'THREE_TO_6M',
      }),
    ).toBe(57);
  });

  it('sums low-tier choices correctly (0+5+5+3 = 13)', () => {
    expect(
      computeQualScore({
        bantBudget: 'UNKNOWN',
        bantAuthority: 'USER',
        bantNeed: 'NICE_TO_HAVE',
        bantTimeline: 'BEYOND_12M',
      }),
    ).toBe(13);
  });

  it('caps at 100', () => {
    const s = computeQualScore({
      bantBudget: 'CONFIRMED',
      bantAuthority: 'DECISION_MAKER',
      bantNeed: 'CRITICAL',
      bantTimeline: 'WITHIN_3M',
    });
    expect(s).toBeLessThanOrEqual(100);
  });
});

describe('qualBand', () => {
  it('returns unknown for null', () => {
    expect(qualBand(null)).toBe('unknown');
  });

  it('returns cold below 30', () => {
    expect(qualBand(0)).toBe('cold');
    expect(qualBand(29)).toBe('cold');
  });

  it('returns warm in [30, 70)', () => {
    expect(qualBand(30)).toBe('warm');
    expect(qualBand(57)).toBe('warm');
    expect(qualBand(69)).toBe('warm');
  });

  it('returns hot at 70+', () => {
    expect(qualBand(70)).toBe('hot');
    expect(qualBand(100)).toBe('hot');
  });
});
