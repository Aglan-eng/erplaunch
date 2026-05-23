/**
 * Phase 70.2 — Go-live readiness helper.
 *
 * Shared logic that decides whether a project is allowed to move from
 * UAT into GOLIVE. Today the only blocker is an unresolved CRITICAL
 * issue on the engagement's issue log. Both the legacy
 * POST /engagements/:id/advance and the real-UI PATCH /customers/:id/stage
 * route call this so both paths enforce the gate identically.
 *
 * Aging and an explicit "blocks go-live" flag arrive in a later
 * sub-phase. There is no override path.
 */

/** Minimal shape we care about — keeps this helper independent of the
 *  full IssueItem row (which carries timestamps + foreign keys we
 *  don't need here). */
export interface GoLiveBlockerCandidate {
  title?: string | null;
  priority?: string | null;
  status?: string | null;
}

export interface GoLiveBlocker {
  title: string;
  priority: string;
}

/**
 * Pure function — returns the subset of issues that hard-block the
 * UAT → GOLIVE transition, mapped into the {title, priority} shape
 * the API response uses. An empty array means "no blockers; advance".
 */
export function findGoLiveBlockers(
  issues: ReadonlyArray<GoLiveBlockerCandidate>,
): GoLiveBlocker[] {
  return issues
    .filter((i) => i.priority === 'CRITICAL' && i.status !== 'RESOLVED')
    .map((i) => ({
      title: i.title ?? '',
      priority: i.priority ?? 'CRITICAL',
    }));
}

/**
 * Standard 409 body shape both routes return. Centralised so the
 * message wording stays identical between the engagement-advance
 * path and the customer-stage path.
 */
export function buildGoLiveBlockedResponse(blockers: ReadonlyArray<GoLiveBlocker>): {
  error: { code: 'GOLIVE_READINESS_BLOCKED'; message: string; blocking: GoLiveBlocker[] };
} {
  return {
    error: {
      code: 'GOLIVE_READINESS_BLOCKED',
      message: `Cannot move to Go-live — ${blockers.length} unresolved critical issue${blockers.length === 1 ? '' : 's'} must be resolved first.`,
      blocking: [...blockers],
    },
  };
}
