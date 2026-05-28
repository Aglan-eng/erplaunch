/**
 * Phase 51.2 — exports routes (HTML/CSS-rendered PDFs).
 *
 * Currently surfaces a single endpoint:
 *
 *   POST /api/exports/proposal — render a ProposalInput body into a
 *                                Canva-grade firm-branded PDF.
 *
 * Lives at /api/exports/* (plural) — distinct from the existing
 * `/api/v1/export/*` (singular) surface used by the older
 * single-engagement export jobs. The new pipeline is template-
 * driven and serves any caller that can construct a ProposalInput
 * payload (Phase 52.4's Documents tab will be the first SPA-side
 * consumer).
 */

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { renderProposalPdf } from '../services/exporters/templates/proposal/index.js';
import {
  generateRenewalProposal,
  generateRenewalQuote,
} from '../services/exporters/templates/renewal/index.js';
import { generateRevisedProposal } from '../services/exporters/templates/revised-proposal/index.js';
import { generateCommercialComparison } from '../services/exporters/templates/commercial-comparison/index.js';
import { generateProposalA4 } from '../services/exporters/templates/proposal-a4/index.js';
import { getCustomer } from '../db/customer.js';
import { getFirmBranding } from '../db/firmBranding.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __exportsRouteDir = path.dirname(fileURLToPath(import.meta.url));
import { renderSowPdf } from '../services/exporters/templates/sow/index.js';
import { RenderQueueFullError } from '../services/exporters/puppeteerBrowser.js';
import { DOCUMENT_CATALOG } from '../services/exporters/documentCatalog.js';
import { loadEngagementContext } from '../services/exporters/loadEngagementContext.js';
import { markdownToPdf } from '../services/exporters/markdownToPdf.js';
import { getFirmBrandingForExport } from '../db/firmBranding.js';
import { getFirmTemplate } from '../db/firmTemplate.js';
import { generateBRD } from '../services/generators/brdGenerator.js';
import { generateKickoff } from '../services/generators/kickoffGenerator.js';
import { generateCutoverRunbook } from '../services/generators/cutoverRunbookGenerator.js';
import { generateCutoverCommPlan } from '../services/generators/cutoverCommPlanGenerator.js';
import { generateDailyReadinessChecklist } from '../services/generators/dailyReadinessChecklistGenerator.js';
import { generateMigrationRunbook } from '../services/generators/migrationRunbookGenerator.js';
import { generateHypercarePlan } from '../services/generators/hypercarePlanGenerator.js';
import { generateHypercareExitReport } from '../services/generators/hypercareExitReportGenerator.js';
import { generateUATPlan } from '../services/generators/uatGenerator.js';
import { generateSignOffMatrix } from '../services/generators/signOffMatrixGenerator.js';
import { generateSolutionDoc } from '../services/generators/solutionDocGenerator.js';
import { generateScopeDocument } from '../services/generators/scopeDocumentGenerator.js';
import { generateFitGapAnalysis } from '../services/generators/fitGapAnalysisGenerator.js';
import { generateConfigurationWorkbook } from '../services/generators/configurationWorkbookGenerator.js';
import { generateBuildProgressReport } from '../services/generators/buildProgressReportGenerator.js';
import { generateRequirementsDocument } from '../services/generators/requirementsDocumentGenerator.js';
import { generateSlaAgreement } from '../services/generators/slaAgreementGenerator.js';
import { generateMonthlyServiceReport } from '../services/generators/monthlyServiceReportGenerator.js';
import { generateCapabilityStatement } from '../services/generators/capabilityStatementGenerator.js';
import { generateDiscoveryCallSummary } from '../services/generators/discoveryCallSummaryGenerator.js';

/**
 * Phase-52.9.2 hotfix — hard timeout for any PDF render.
 *
 * Without this, a stuck Chromium launch / `page.pdf()` call hangs the
 * HTTP connection forever (the production symptom that produced the
 * "spinning generate button" bug report). Configurable via
 * PDF_RENDER_TIMEOUT_MS for local debugging; defaults to 30 seconds
 * which is comfortably above the ~1.5s cold-start + ~500ms warm
 * render observed in the Phase 51 bench.
 */
const PDF_RENDER_TIMEOUT_MS = (() => {
  const raw = process.env.PDF_RENDER_TIMEOUT_MS;
  const n = raw ? parseInt(raw, 10) : NaN;
  // Phase 54.2 — raised from 30s → 60s. On Render's 512MB tier a
  // cold-start render of the landscape slide deck can run 20-40s; the
  // 30s ceiling tripped legitimate renders and surfaced as "Network
  // Error" in the client. The axios export call carries a matching
  // 65s timeout so the server's 504 lands before the client aborts.
  return Number.isFinite(n) && n > 0 ? n : 60_000;
})();

export class PdfRenderTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`PDF render exceeded ${timeoutMs}ms timeout`);
    this.name = 'PdfRenderTimeoutError';
  }
}

/**
 * Race `fn()` against a timeout. Used by the route layer to enforce a
 * hard upper bound on PDF rendering — see PDF_RENDER_TIMEOUT_MS above.
 * Exported for tests; route handlers use the no-arg `withRenderTimeout`
 * shorthand.
 */
export async function withRenderTimeoutMs<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new PdfRenderTimeoutError(timeoutMs)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRenderTimeout<T>(fn: () => Promise<T>): Promise<T> {
  return withRenderTimeoutMs(fn, PDF_RENDER_TIMEOUT_MS);
}

const ProposalLineItemSchema = z.object({
  description: z.string().min(1).max(500),
  qty: z.number().int().nonnegative(),
  unitPrice: z.number().nonnegative(),
  total: z.number().nonnegative(),
});

const ProposalPricingSchema = z.object({
  lineItems: z.array(ProposalLineItemSchema).max(200),
  subtotal: z.number().nonnegative(),
  tax: z.number().nonnegative().optional(),
  total: z.number().nonnegative(),
  // ISO 4217 alpha-3 — match the renderer's expectation. Letting any
  // string through risks an Intl.NumberFormat throw on invalid input.
  currency: z.string().regex(/^[A-Z]{3}$/),
});

const ProposalContentSchema = z.object({
  title: z.string().min(1).max(500),
  date: z.string().min(1),
  preparedBy: z.string().min(1).max(200),
  summary: z.string().max(50_000),
  scope: z.array(z.string().min(1).max(500)).max(200),
  approach: z.string().max(50_000),
  deliverables: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        description: z.string().min(1).max(2000),
      }),
    )
    .max(100),
  timeline: z
    .array(
      z.object({
        phase: z.string().min(1).max(200),
        weeks: z.number().int().nonnegative(),
        description: z.string().min(1).max(2000),
      }),
    )
    .max(100),
  pricing: ProposalPricingSchema,
  terms: z.string().max(50_000),
});

const ProposalInputBodySchema = z.object({
  // firmId in the body is ignored — the renderer always uses
  // request.jwtUser.firmId for tenant isolation. The field is left
  // optional on the schema so we don't reject legitimate clients
  // that include it by habit.
  firmId: z.string().optional(),
  customer: z.object({
    name: z.string().min(1).max(200),
    address: z.string().max(1000).optional(),
    contactName: z.string().max(200).optional(),
  }),
  proposal: ProposalContentSchema,
});

export async function exportsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  registerSowRoute(fastify);
  registerGeneratorRoutes(fastify);
  registerRenewalRoutes(fastify);

  // Phase 53.2 — per-stage document catalog. The frontend Documents
  // tab reads this to decide which docs belong to the customer's
  // current stage + which already have a working generator.
  fastify.get('/exports/catalog', async (_request, reply) => {
    return reply.send({ documents: DOCUMENT_CATALOG });
  });

  fastify.post('/exports/proposal', async (request, reply) => {
    const parsed = ProposalInputBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      });
    }

    // Always source firmId from the authenticated session — the
    // request body's firmId is informational only.
    const firmId = request.jwtUser.firmId;

    try {
      const pdf = await withRenderTimeout(() =>
        renderProposalPdf({
          firmId,
          customer: parsed.data.customer,
          proposal: parsed.data.proposal,
        }),
      );
      const filename = buildFilename(parsed.data.customer.name, parsed.data.proposal.title);
      return reply
        .type('application/pdf')
        .header('Content-Length', String(pdf.byteLength))
        .header('Content-Disposition', contentDispositionForPdf(filename))
        .send(pdf);
    } catch (err) {
      if (err instanceof RenderQueueFullError) {
        return reply
          .code(503)
          .header('Retry-After', '5')
          .send({ error: { code: 'QUEUE_FULL', message: err.message } });
      }
      if (err instanceof PdfRenderTimeoutError) {
        request.log.error(`[exports.proposal] timeout: ${err.message}`);
        return reply
          .code(504)
          .send({ error: { code: 'RENDER_TIMEOUT', message: err.message } });
      }
      request.log.error(
        `[exports.proposal] render failed: ${err instanceof Error ? err.stack : String(err)}`,
      );
      return reply.code(500).send({
        error: {
          code: 'RENDER_FAILED',
          message: err instanceof Error ? err.message : 'Unknown render error',
        },
      });
    }
  });
}

function buildFilename(customerName: string, proposalTitle: string): string {
  const safe = (s: string): string =>
    s.replace(/[^A-Za-z0-9._\- ]+/g, '_').trim() || 'document';
  // Note: the joining em-dash is intentional for the *display* name —
  // contentDispositionForPdf() strips non-ASCII before it lands in the
  // HTTP header and surfaces the original via `filename*=UTF-8''…` so
  // modern browsers still see the pretty version.
  return `${safe(customerName)} — ${safe(proposalTitle)}.pdf`;
}

/**
 * Build a valid RFC-6266 / RFC-5987 `Content-Disposition` header for a
 * PDF download.
 *
 * Bug being fixed: Node's HTTP layer is Latin-1 only for header values
 * (`ERR_INVALID_CHAR` is thrown by `storeHeader` the moment any byte
 * sits outside 0x20–0x7E). Customer names like `[DEMO] Gamma Proposal`
 * are fine, but document titles that include em-dashes (—), smart
 * quotes (‘ ’ “ ”), non-breaking spaces, or non-Latin scripts blow
 * the response up with a 500 *after* the PDF has already rendered.
 *
 * Strategy:
 *   - Produce an ASCII-only fallback `filename="…"` for HTTP/1.1
 *     compliance and any client that doesn't grok RFC 5987.
 *   - Always also emit `filename*=UTF-8''<percent-encoded>` so modern
 *     browsers display the original (em-dashes, accents, etc.) intact.
 *
 * The function never throws — empty/all-stripped names fall back to
 * `"document.pdf"`.
 */
export function contentDispositionForPdf(rawName: string): string {
  const trimmed = rawName.trim();
  const ascii =
    trimmed
      .normalize('NFKD')
      // eslint-disable-next-line no-control-regex
      .replace(/[^\x20-\x7E]/g, '') // drop non-ASCII (em-dash, smart quotes, nbsp, …)
      .replace(/["\\]/g, '') // drop quotes/backslashes — break the header otherwise
      .replace(/\s+/g, ' ')
      .trim() || 'document';
  const ensurePdf = (s: string): string => (s.toLowerCase().endsWith('.pdf') ? s : `${s}.pdf`);
  const asciiFile = ensurePdf(ascii);
  const utf8Source = ensurePdf(trimmed || 'document');
  const utf8File = encodeURIComponent(utf8Source);
  return `attachment; filename="${asciiFile}"; filename*=UTF-8''${utf8File}`;
}

// ─── Phase 51.3 — SOW endpoint ─────────────────────────────────────────────

const SowDeliverableSchema = z.object({
  id: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(5000),
  acceptanceCriteria: z.string().min(1).max(5000),
});

const SowMilestoneSchema = z.object({
  name: z.string().min(1).max(200),
  targetDate: z.string().min(1),
  paymentPercent: z.number().min(0).max(100),
});

const SowFeesSchema = z.object({
  fixedFee: z.number().nonnegative().optional(),
  tAndM: z
    .object({
      rate: z.number().nonnegative(),
      estimatedHours: z.number().nonnegative(),
      cap: z.number().nonnegative().optional(),
    })
    .optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  paymentTerms: z.string().min(1).max(2000),
});

const SowSignaturesSchema = z.object({
  firmSignatoryName: z.string().min(1).max(200),
  firmSignatoryTitle: z.string().min(1).max(200),
  customerSignatoryName: z.string().min(1).max(200),
  customerSignatoryTitle: z.string().min(1).max(200),
});

const SowContentSchema = z.object({
  title: z.string().min(1).max(500),
  effectiveDate: z.string().min(1),
  referenceProposalNumber: z.string().max(100).optional(),
  projectOverview: z.string().max(50_000),
  inScope: z.array(z.string().min(1).max(500)).max(200),
  outOfScope: z.array(z.string().min(1).max(500)).max(200),
  deliverables: z.array(SowDeliverableSchema).max(100),
  milestones: z.array(SowMilestoneSchema).max(100),
  assumptions: z.array(z.string().min(1).max(500)).max(200),
  changeOrderProcess: z.string().max(50_000),
  fees: SowFeesSchema,
  termAndTermination: z.string().max(50_000),
  signatures: SowSignaturesSchema,
});

const SowInputBodySchema = z.object({
  // firmId in the body is ignored — sourced from jwtUser for tenant
  // isolation. See note on the proposal route above.
  firmId: z.string().optional(),
  customer: z.object({
    name: z.string().min(1).max(200),
    address: z.string().max(1000).optional(),
    contactName: z.string().max(200).optional(),
  }),
  sow: SowContentSchema,
});

// ─── Phase 54.2 — markdown-generator-backed exports ────────────────────────
//
// Two real generators wired through to the Documents tab. Each
// loads engagement context, runs the generator → markdown, then
// markdownToPdf() with the firm's brand pack. The output mirrors
// what `processJob` writes to disk during a full engagement
// generation run.

async function buildExportMeta(firmId: string, title: string, clientName: string) {
  const branding = await getFirmBrandingForExport(firmId);
  const template = (await getFirmTemplate(firmId)) ?? null;
  return {
    title,
    firm: {
      ...branding,
      ...(template ?? {
        tagline: null,
        subtitle: null,
        companyDescription: null,
        whyUs: null,
        methodology: [],
        roadmap: [],
        proposalStructure: [],
        pricingTemplate: [],
        industryVerticals: [],
        voiceGuide: null,
        ctaOptions: [],
        themeFontFamily: null,
        themeHeadlineCase: null,
        themeAccentColor: null,
        templateVersion: 1,
      }),
    },
    engagement: { client: clientName, code: null as string | null },
  };
}

const GeneratorExportBodySchema = z.object({
  customerId: z.string().min(1).max(200),
});

function pdfFilename(prefix: string, clientName: string): string {
  const safe = clientName.replace(/[^A-Za-z0-9._\- ]+/g, '_').trim() || 'document';
  return `${safe} — ${prefix}.pdf`;
}

function registerGeneratorRoute(
  fastify: FastifyInstance,
  routeId: string,
  pdfTitle: string,
  generate: (ctx: Awaited<ReturnType<typeof loadEngagementContext>>) => string,
): void {
  fastify.post(`/exports/${routeId}`, async (request, reply) => {
    const parsed = GeneratorExportBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      });
    }
    const firmId = request.jwtUser.firmId;
    const ctx = await loadEngagementContext(parsed.data.customerId);
    if (!ctx) {
      return reply.code(404).send({
        error: { code: 'NOT_FOUND', message: 'Customer / engagement not found for that id.' },
      });
    }
    try {
      const markdown = generate(ctx);
      const meta = await buildExportMeta(firmId, pdfTitle, ctx.clientName);
      const pdf = await withRenderTimeout(() => markdownToPdf(markdown, meta));
      const filename = pdfFilename(pdfTitle, ctx.clientName);
      return reply
        .type('application/pdf')
        .header('Content-Length', String(pdf.byteLength))
        .header('Content-Disposition', contentDispositionForPdf(filename))
        .send(pdf);
    } catch (err) {
      if (err instanceof PdfRenderTimeoutError) {
        request.log.error(`[exports.${routeId}] timeout: ${err.message}`);
        return reply
          .code(504)
          .send({ error: { code: 'RENDER_TIMEOUT', message: err.message } });
      }
      request.log.error(
        `[exports.${routeId}] failed: ${err instanceof Error ? err.stack : String(err)}`,
      );
      return reply.code(500).send({
        error: {
          code: 'RENDER_FAILED',
          message: err instanceof Error ? err.message : 'Unknown render error',
        },
      });
    }
  });
}

type EngCtx = Awaited<ReturnType<typeof loadEngagementContext>>;

function answerStr(ctx: EngCtx, key: string): string | null {
  if (!ctx) return null;
  const v = ctx.answers[key];
  if (v == null) return null;
  return typeof v === 'string' ? v : String(v);
}

function answerNum(ctx: EngCtx, key: string): number | undefined {
  if (!ctx) return undefined;
  const v = ctx.answers[key];
  const n = Number(v);
  return isFinite(n) ? n : undefined;
}

function registerGeneratorRoutes(fastify: FastifyInstance): void {
  registerGeneratorRoute(
    fastify,
    'kickoff-deck',
    'Kickoff Deck',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateKickoff({
        clientName: ctx.clientName,
        adaptor: ctx.adaptor,
        answers: ctx.answers,
        members: ctx.members.map((m) => ({
          name: m.name,
          role: m.role ?? '',
          team: (m.team === 'CONSULTANT' ? 'CONSULTANT' : 'CLIENT') as 'CONSULTANT' | 'CLIENT',
        })),
      });
    },
  );

  registerGeneratorRoute(
    fastify,
    'business-process-document',
    'Business Process Document',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateBRD({
        clientName: ctx.clientName,
        adaptor: ctx.adaptor,
        license: ctx.license,
        answers: ctx.answers,
      });
    },
  );

  registerGeneratorRoute(
    fastify,
    'golive-runbook',
    'Go-Live Runbook',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateCutoverRunbook({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        cutoverStyle: answerStr(ctx, 'odoo.migration.cutoverStyle') ?? answerStr(ctx, 'migration.cutover.cutoverStyle'),
        cutoverWindowHours: answerNum(ctx, 'odoo.migration.cutoverWindowHours') ?? answerNum(ctx, 'migration.cutover.cutoverWindowHours'),
        preFreezeDays: answerNum(ctx, 'odoo.migration.preFreezeDays') ?? answerNum(ctx, 'migration.cutover.preFreezeDays'),
        parallelRunDays: answerNum(ctx, 'odoo.migration.parallelRunDays') ?? answerNum(ctx, 'migration.cutover.parallelRunDays'),
        cutoverTeamRoster: answerStr(ctx, 'cutover.team.cutoverTeamRoster'),
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
        dryRunDates: answerStr(ctx, 'cutover.team.dryRunDates'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'cutover-plan',
    'Cutover Communication Plan',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateCutoverCommPlan({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        cutoverMilestones: answerStr(ctx, 'cutover.communication.cutoverMilestones'),
        escalationContacts: answerStr(ctx, 'cutover.communication.escalationContacts'),
        cutoverTeamRoster: answerStr(ctx, 'cutover.team.cutoverTeamRoster'),
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
        cutoverWindowHours: answerNum(ctx, 'odoo.migration.cutoverWindowHours') ?? answerNum(ctx, 'migration.cutover.cutoverWindowHours'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'golive-checklist',
    'Go-Live Checklist',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateDailyReadinessChecklist({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        hypercareDurationDays: answerNum(ctx, 'hypercare.duration.hypercareDurationDays') ?? answerNum(ctx, 'golive.hypercare.hypercareDurationDays'),
        integrationsList: answerStr(ctx, 'integration.scope.integrationsList') ?? answerStr(ctx, 'golive.integrations.integrationsList'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'data-migration-plan',
    'Data Migration Plan',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateMigrationRunbook({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name ?? '',
        answers: ctx.answers,
        historicalDataDepth: answerStr(ctx, 'migration.details.historicalDataDepth'),
        dryRunPassThreshold: answerStr(ctx, 'migration.readiness.dryRunPassThreshold'),
        migrationCutoffDate: answerStr(ctx, 'migration.readiness.migrationCutoffDate'),
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'hypercare-plan',
    'Hypercare Plan',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateHypercarePlan({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        hypercareLeadName: answerStr(ctx, 'hypercare.team.hypercareLeadName'),
        hypercareTeamRoster: answerStr(ctx, 'hypercare.team.hypercareTeamRoster'),
        sustainmentOwner: answerStr(ctx, 'hypercare.team.sustainmentOwner'),
        hypercareDurationDays:
          answerNum(ctx, 'hypercare.sla.hypercareDurationDays') ??
          answerNum(ctx, 'hypercare.duration.hypercareDurationDays'),
        severityDefinitions: answerStr(ctx, 'hypercare.sla.severityDefinitions'),
        responseTimeBySeverity: answerStr(ctx, 'hypercare.sla.responseTimeBySeverity'),
        businessHoursDefinition: answerStr(ctx, 'hypercare.sla.businessHoursDefinition'),
        dailyStandupTime: answerStr(ctx, 'hypercare.cadence.dailyStandupTime'),
        weeklyReviewTime: answerStr(ctx, 'hypercare.cadence.weeklyReviewTime'),
        warRoomHours: answerStr(ctx, 'hypercare.cadence.warRoomHours'),
        hypercareExitCriteria: answerStr(ctx, 'hypercare.cadence.hypercareExitCriteria'),
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'hypercare-exit-report',
    'Hypercare Exit Report',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateHypercareExitReport({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        hypercareLeadName: answerStr(ctx, 'hypercare.team.hypercareLeadName'),
        sustainmentOwner: answerStr(ctx, 'hypercare.team.sustainmentOwner'),
        hypercareDurationDays:
          answerNum(ctx, 'hypercare.sla.hypercareDurationDays') ??
          answerNum(ctx, 'hypercare.duration.hypercareDurationDays'),
        hypercareExitCriteria: answerStr(ctx, 'hypercare.cadence.hypercareExitCriteria'),
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'uat-test-plan',
    'UAT Test Plan',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateUATPlan({
        clientName: ctx.clientName,
        adaptor: ctx.adaptor,
        answers: ctx.answers,
      });
    },
  );

  registerGeneratorRoute(
    fastify,
    'uat-signoff',
    'UAT Sign-Off Form',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateSignOffMatrix({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        scenariosPerWorkstream: answerStr(ctx, 'testing.scope.scenariosPerWorkstream'),
        testRoles: answerStr(ctx, 'testing.scope.testRoles'),
        standardRoleCustomization: answerStr(ctx, 'ns.design.standardRoleCustomization'),
        members: ctx.members.map((m) => ({
          name: m.name,
          role: m.role ?? '',
          team: m.team === 'CONSULTANT' ? 'CONSULTANT' : 'CLIENT',
        })),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'solution-design',
    'Solution Design',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateSolutionDoc({
        clientName: ctx.clientName,
        adaptor: ctx.adaptor,
        license: ctx.license,
        answers: ctx.answers,
        conflicts: [],
      });
    },
  );

  registerGeneratorRoute(
    fastify,
    'scope-document',
    'Scope Document',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateScopeDocument({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        licenseEdition: ctx.license.edition,
        licenseModules: ctx.license.modules,
        changeRequestProcess: answerStr(ctx, 'stabilization.governance.changeRequestProcess'),
        successCriteria:
          answerStr(ctx, 'kickoff.mandate.successCriteria') ??
          answerStr(ctx, 'kickoff.mandate.success'),
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'fit-gap-analysis',
    'Fit-Gap Analysis',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateFitGapAnalysis({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        licenseEdition: ctx.license.edition,
        licenseModules: ctx.license.modules,
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'configuration-workbook',
    'Configuration Workbook',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateConfigurationWorkbook({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        licenseEdition: ctx.license.edition,
        licenseModules: ctx.license.modules,
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'build-progress-report',
    'Build Progress Report',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateBuildProgressReport({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        licenseModules: ctx.license.modules,
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'requirements-document',
    'Requirements Document',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateRequirementsDocument({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        licenseEdition: ctx.license.edition,
        licenseModules: ctx.license.modules,
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'sla-agreement',
    'SLA Agreement',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateSlaAgreement({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
        licenseEdition: ctx.license.edition,
        targetGoLiveDate: answerStr(ctx, 'kickoff.mandate.targetGoLiveDate'),
      }).markdown;
    },
  );

  registerGeneratorRoute(
    fastify,
    'monthly-service-report',
    'Monthly Service Report',
    (ctx) => {
      if (!ctx) throw new Error('Engagement context missing');
      return generateMonthlyServiceReport({
        clientName: ctx.clientName,
        adaptorName: ctx.adaptor?.name,
      }).markdown;
    },
  );

  const capabilityStatementGenerate = (ctx: EngCtx): string => {
    if (!ctx) throw new Error('Engagement context missing');
    return generateCapabilityStatement({
      clientName: ctx.clientName,
      adaptorName: ctx.adaptor?.name,
    }).markdown;
  };

  const discoveryCallSummaryGenerate = (ctx: EngCtx): string => {
    if (!ctx) throw new Error('Engagement context missing');
    return generateDiscoveryCallSummary({
      clientName: ctx.clientName,
      adaptorName: ctx.adaptor?.name,
      attendees: ctx.members.map((m) => ({ name: m.name, role: m.role ?? '' })),
    }).markdown;
  };

  registerGeneratorRoute(fastify, 'capability-statement', 'Capability Statement', capabilityStatementGenerate);
  registerGeneratorRoute(fastify, 'qualified-capability-statement', 'Capability Statement', capabilityStatementGenerate);
  registerGeneratorRoute(fastify, 'discovery-call-summary', 'Discovery Call Summary', discoveryCallSummaryGenerate);
  registerGeneratorRoute(fastify, 'qualified-discovery-call-summary', 'Discovery Call Summary', discoveryCallSummaryGenerate);
}

function registerSowRoute(fastify: FastifyInstance): void {
  fastify.post('/exports/sow', async (request, reply) => {
    const parsed = SowInputBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      });
    }

    const firmId = request.jwtUser.firmId;
    try {
      const pdf = await withRenderTimeout(() =>
        renderSowPdf({
          firmId,
          customer: parsed.data.customer,
          sow: parsed.data.sow,
        }),
      );
      const filename = buildFilename(parsed.data.customer.name, `${parsed.data.sow.title} (SOW)`);
      return reply
        .type('application/pdf')
        .header('Content-Length', String(pdf.byteLength))
        .header('Content-Disposition', contentDispositionForPdf(filename))
        .send(pdf);
    } catch (err) {
      if (err instanceof RenderQueueFullError) {
        return reply
          .code(503)
          .header('Retry-After', '5')
          .send({ error: { code: 'QUEUE_FULL', message: err.message } });
      }
      if (err instanceof PdfRenderTimeoutError) {
        request.log.error(`[exports.sow] timeout: ${err.message}`);
        return reply
          .code(504)
          .send({ error: { code: 'RENDER_TIMEOUT', message: err.message } });
      }
      request.log.error(
        `[exports.sow] render failed: ${err instanceof Error ? err.stack : String(err)}`,
      );
      return reply.code(500).send({
        error: {
          code: 'RENDER_FAILED',
          message: err instanceof Error ? err.message : 'Unknown render error',
        },
      });
    }
  });
}

// ─── Phase 78.1 — Renewal Quote + Renewal Proposal ──────────────────────────

function registerRenewalRoutes(fastify: FastifyInstance): void {
  const handle = (
    routeId:
      | 'renewal-quote'
      | 'renewal-proposal'
      | 'revised-proposal'
      | 'commercial-comparison'
      | 'proposal-a4',
    pdfTitle: string,
    render: (input: {
      customerId: string;
      firmId: string;
      preparedByName: string | null;
    }) => Promise<Buffer>,
  ) => {
    fastify.post(`/exports/${routeId}`, async (request, reply) => {
      const parsed = GeneratorExportBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
        });
      }
      const firmId = request.jwtUser.firmId;
      const customerId = parsed.data.customerId;
      // Phase 78.1.1 — renewal docs only need Customer + firm + pricing
      // lines (the generator queries those directly). The earlier
      // loadEngagementContext call read a `license` column that doesn't
      // exist on prod and 500'd the route. Validate the customer
      // belongs to this firm and pull its display name for the
      // filename — that's all the route layer needs.
      const customer = await getCustomer(customerId, firmId);
      if (!customer) {
        return reply.code(404).send({
          error: { code: 'NOT_FOUND', message: 'Customer not found for that id.' },
        });
      }
      try {
        const pdf = await withRenderTimeout(() =>
          render({
            customerId,
            firmId,
            preparedByName: request.jwtUser.name ?? null,
          }),
        );
        const filename = pdfFilename(pdfTitle, customer.name);
        return reply
          .type('application/pdf')
          .header('Content-Length', String(pdf.byteLength))
          .header('Content-Disposition', contentDispositionForPdf(filename))
          .send(pdf);
      } catch (err) {
        if (err instanceof RenderQueueFullError) {
          return reply
            .code(503)
            .header('Retry-After', '5')
            .send({ error: { code: 'QUEUE_FULL', message: err.message } });
        }
        if (err instanceof PdfRenderTimeoutError) {
          request.log.error(`[exports.${routeId}] timeout: ${err.message}`);
          return reply
            .code(504)
            .send({ error: { code: 'RENDER_TIMEOUT', message: err.message } });
        }
        request.log.error(
          `[exports.${routeId}] render failed: ${err instanceof Error ? err.stack : String(err)}`,
        );
        return reply.code(500).send({
          error: {
            code: 'RENDER_FAILED',
            message: err instanceof Error ? err.message : 'Unknown render error',
          },
        });
      }
    });
  };

  handle('renewal-quote', 'Renewal Quote', generateRenewalQuote);
  handle('renewal-proposal', 'Renewal Proposal', generateRenewalProposal);
  handle('revised-proposal', 'Revised Proposal', generateRevisedProposal);
  handle('commercial-comparison', 'Commercial Comparison', generateCommercialComparison);
  handle('proposal-a4', 'Technical Proposal (A4)', generateProposalA4);

  // ── Phase 80.1 — Company Profile static-PDF passthrough ─────────────
  fastify.post('/exports/company-profile', async (request, reply) => {
    const parsed = GeneratorExportBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      });
    }
    const { firmId } = request.jwtUser;
    const customerId = parsed.data.customerId;
    const customer = await getCustomer(customerId, firmId);
    if (!customer) {
      return reply.code(404).send({
        error: { code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found.' },
      });
    }
    const branding = await getFirmBranding(firmId);
    if (!branding?.companyProfilePdfUrl) {
      return reply.code(404).send({
        error: {
          code: 'COMPANY_PROFILE_NOT_SET',
          message:
            'No Company Profile uploaded for this firm. Upload one under Settings → Brand Pack.',
        },
      });
    }
    const filePath = path.join(
      __exportsRouteDir,
      '..',
      '..',
      'uploads',
      'firm-assets',
      firmId,
      'company-profile.pdf',
    );
    try {
      const buffer = await fs.readFile(filePath);
      const filename = pdfFilename('Company Profile', customer.name);
      return reply
        .type('application/pdf')
        .header('Content-Length', String(buffer.byteLength))
        .header('Content-Disposition', contentDispositionForPdf(filename))
        .send(buffer);
    } catch {
      return reply.code(404).send({
        error: {
          code: 'FILE_MISSING',
          message: 'Company Profile file is missing on disk. Please re-upload.',
        },
      });
    }
  });
}
