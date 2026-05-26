/**
 * Phase 77.1 — BANT qualification + 0–100 score.
 *
 * Score formula (simple, deterministic, easy to explain in a demo):
 *   Budget    confirmed=25, estimated=12, unknown=0
 *   Authority decision_maker=25, influencer=15, user=5, unknown=0
 *   Need      critical=25, important=15, nice_to_have=5, unknown=0
 *   Timeline  within_3m=25, 3_to_6m=15, 6_to_12m=8, beyond_12m=3, unknown=0
 *
 * Max 100. A LEAD with all four "unknown" scores 0; a fully-qualified
 * LEAD scores 100. The number is recomputed on every update.
 */

export const BANT_BUDGET_VALUES = ['CONFIRMED', 'ESTIMATED', 'UNKNOWN'] as const;
export const BANT_AUTHORITY_VALUES = ['DECISION_MAKER', 'INFLUENCER', 'USER', 'UNKNOWN'] as const;
export const BANT_NEED_VALUES = ['CRITICAL', 'IMPORTANT', 'NICE_TO_HAVE', 'UNKNOWN'] as const;
export const BANT_TIMELINE_VALUES = [
  'WITHIN_3M',
  'THREE_TO_6M',
  'SIX_TO_12M',
  'BEYOND_12M',
  'UNKNOWN',
] as const;

export type BantBudget = (typeof BANT_BUDGET_VALUES)[number];
export type BantAuthority = (typeof BANT_AUTHORITY_VALUES)[number];
export type BantNeed = (typeof BANT_NEED_VALUES)[number];
export type BantTimeline = (typeof BANT_TIMELINE_VALUES)[number];

export interface BantFields {
  bantBudget: BantBudget | null;
  bantAuthority: BantAuthority | null;
  bantNeed: BantNeed | null;
  bantTimeline: BantTimeline | null;
}

export function isBantBudget(s: string): s is BantBudget {
  return (BANT_BUDGET_VALUES as readonly string[]).includes(s);
}
export function isBantAuthority(s: string): s is BantAuthority {
  return (BANT_AUTHORITY_VALUES as readonly string[]).includes(s);
}
export function isBantNeed(s: string): s is BantNeed {
  return (BANT_NEED_VALUES as readonly string[]).includes(s);
}
export function isBantTimeline(s: string): s is BantTimeline {
  return (BANT_TIMELINE_VALUES as readonly string[]).includes(s);
}

export function computeQualScore(b: BantFields): number {
  let s = 0;
  switch (b.bantBudget) {
    case 'CONFIRMED': s += 25; break;
    case 'ESTIMATED': s += 12; break;
    default: break;
  }
  switch (b.bantAuthority) {
    case 'DECISION_MAKER': s += 25; break;
    case 'INFLUENCER': s += 15; break;
    case 'USER': s += 5; break;
    default: break;
  }
  switch (b.bantNeed) {
    case 'CRITICAL': s += 25; break;
    case 'IMPORTANT': s += 15; break;
    case 'NICE_TO_HAVE': s += 5; break;
    default: break;
  }
  switch (b.bantTimeline) {
    case 'WITHIN_3M': s += 25; break;
    case 'THREE_TO_6M': s += 15; break;
    case 'SIX_TO_12M': s += 8; break;
    case 'BEYOND_12M': s += 3; break;
    default: break;
  }
  return Math.min(100, s);
}

export function qualBand(score: number | null): 'cold' | 'warm' | 'hot' | 'unknown' {
  if (score == null) return 'unknown';
  if (score < 30) return 'cold';
  if (score < 70) return 'warm';
  return 'hot';
}
