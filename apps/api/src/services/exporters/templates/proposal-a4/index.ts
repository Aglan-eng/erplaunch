/**
 * Phase 79.C.1 + 79.C.2 — 14-page Xelerate Proposal A4 renderer.
 *
 * Bookends (Cover, Letter, TOC, Acceptance, Thank You) are fully
 * designed; pages 4–12 are fully content-filled per the Canva template
 * (Phase 79.C.2). Firm boilerplate is currently hard-coded with
 * Xelerate-flavored defaults; a later round can promote these to firm
 * template config.
 *
 * Ships alongside the existing slide-deck `proposal` generator — it is
 * NOT a replacement.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import Handlebars from 'handlebars';

import { withPage } from '../../puppeteerBrowser.js';
import { formatDate, loadFirmIdentity } from '../_shared/brandPackCss.js';
import { getFirmBranding } from '../../../../db/firmBranding.js';
import { getCustomer } from '../../../../db/customer.js';
import { listPricingLines, pricingTotalCents } from '../../../../db/customerPricing.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_HTML = readFileSync(join(__dirname, 'template.html'), 'utf8');
const TEMPLATE_CSS = readFileSync(join(__dirname, 'template.css'), 'utf8');
const compiledTemplate = Handlebars.compile(TEMPLATE_HTML, { noEscape: false });

export interface ProposalA4Input {
  customerId: string;
  firmId: string;
  preparedByName?: string | null;
}

const TOC_ROWS: ReadonlyArray<{ num: string; name: string; page: string }> = [
  { num: '01', name: 'Executive Summary', page: '04' },
  { num: '02', name: 'Scope of Work', page: '05' },
  { num: '03', name: 'In-Scope & Out-of-Scope', page: '06' },
  { num: '04', name: 'Project Plan & Duration', page: '07' },
  { num: '05', name: 'Project Team & Resources', page: '08' },
  { num: '06', name: 'Implementation Methodology', page: '09' },
  { num: '07', name: 'Boundaries & Assumptions', page: '10' },
  { num: '08', name: 'Escalation & Change Management', page: '11' },
  { num: '09', name: 'Commercial Section', page: '12' },
  { num: '10', name: 'Acceptance & Sign-Off', page: '13' },
];

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function generateProposalA4(input: ProposalA4Input): Promise<Buffer> {
  const customer = await getCustomer(input.customerId, input.firmId);
  if (!customer) {
    throw new Error(`generateProposalA4: customer not found ${input.customerId}`);
  }

  const firm = await loadFirmIdentity(input.firmId);
  const branding = await getFirmBranding(input.firmId);
  const lines = await listPricingLines(input.customerId);
  const totalCents = pricingTotalCents(lines);

  const partnerLabel =
    (firm.tagline ?? '').trim() || 'Professional Services Partner';
  const engagementName = 'Oracle NetSuite ERP';

  // ─── Page 4 — Executive Summary ────────────────────────────────────
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const exec = {
    totalDays: totalQty > 0 ? String(totalQty * 5) : '60',
    phases: '5',
    modules: String(Math.max(1, lines.length)),
    hypercare: '1',
  };
  const whyCards = [
    {
      num: '01',
      title: `${firm.displayName} Specialists`,
      body: `A regional ${engagementName} practice focused exclusively on enterprise ERP delivery, with deep functional and technical expertise.`,
    },
    {
      num: '02',
      title: 'Joint Ownership Model',
      body: `We work side-by-side with your team — knowledge transfer is built into every phase, not bolted on at the end.`,
    },
    {
      num: '03',
      title: 'Methodology-Driven',
      body: `A proven five-phase delivery framework: Initiate, Design, Configure, Validate, Deploy — with formal sign-off at each gate.`,
    },
  ];

  // ─── Page 5 — Scope modules ────────────────────────────────────────
  const modulesInScope =
    lines.length > 0
      ? lines.slice(0, 4).map((l, i) => ({
          num: String(i + 1).padStart(2, '0'),
          group: 'FUNCTIONAL MODULE',
          name: l.label,
          body: `Activation of the ${l.label}: configuration, training, and integration with existing processes per the customer's operational context.`,
        }))
      : [
          {
            num: '01',
            group: 'FINANCIAL MANAGEMENT',
            name: 'Fixed Assets Module',
            body: 'Activation of the Fixed Assets module covering asset registration, depreciation methods, and integration with the General Ledger.',
          },
        ];

  // ─── Page 6 — In/Out scope ─────────────────────────────────────────
  const scopeIn = [
    {
      group: 'Procure-to-Pay',
      items: [
        'Advanced Procurement (PR, RFQ, automated approvals, service items, expense categories)',
      ],
    },
    {
      group: 'Order-to-Cash',
      items: [
        'Estimate (Quotation) process within CRM',
        'Return Management Authorization (RMA)',
        'Credit Limit approvals',
      ],
    },
    { group: 'Finance', items: ['Fixed Assets module activation'] },
    {
      group: 'Production',
      items: [
        'Work Order process — basic enablement (no routing or hours/materials monitoring)',
      ],
    },
  ];
  const scopeOut = [
    {
      group: 'Company Structure',
      items: [
        'New holding company & subsidiary restructuring',
        'Consolidation & intercompany transactions setup',
      ],
    },
    {
      group: 'Finance',
      items: [
        'Chart of Accounts segmentation redesign',
        'Fiscal year alignment (Jan–Dec)',
        'Advanced GL features (Amortization, Allocations, enhanced reporting)',
      ],
    },
    {
      group: 'Order-to-Cash',
      items: ['Discount Approval workflows', 'Website Inventory integration'],
    },
    {
      group: 'Integrations',
      items: [
        'Third-party integrations (e-commerce, WMS, external systems) — recommended for Phase 2',
      ],
    },
  ];

  // ─── Page 7 — Project plan ─────────────────────────────────────────
  const plan = {
    totalDays: totalQty > 0 ? String(totalQty * 5) : '60',
    durationMonths: '3',
  };
  const deliveryPhases = [
    { num: '01', name: 'Initiate', body: 'Project kickoff and detailed planning' },
    {
      num: '02',
      name: 'Configure',
      body: 'Activation of new features & process enhancements',
    },
    { num: '03', name: 'Validate', body: 'Business process validation & UAT' },
    { num: '04', name: 'Train', body: 'End-user training on new functionality' },
    { num: '05', name: 'Go-Live', body: 'Cutover to production' },
    { num: '06', name: 'Hypercare', body: 'One month of post-go-live support' },
  ];

  // ─── Page 8 — Team ────────────────────────────────────────────────
  const firmTeamRoles = [
    {
      name: 'Project Manager',
      org: firm.displayName.toUpperCase(),
      body: `${firm.displayName} will assign a Project Manager (PM) responsible for overseeing ${firm.displayName} resources, ensuring adherence to the project plan, managing deliverables, and acting as the primary point of escalation for the duration of the engagement.`,
    },
    {
      name: 'Consultant',
      org: firm.displayName.toUpperCase(),
      body: `The Consultant works directly with ${customer.name}'s functional leads to develop business processes and configure or customize the system to meet the requirements set out in this SOW. The Consultant is the day-to-day point of contact for all implementation matters.`,
    },
    {
      name: 'Trainer',
      org: firm.displayName.toUpperCase(),
      body: 'The Trainer is responsible for the delivery of customized end-user training, tailored to each audience and aligned with the configured business processes.',
    },
  ];
  const clientTeamRoles = [
    {
      title: 'Project Manager',
      customerLabel: customer.name.toUpperCase(),
      body: `The Customer Project Manager (CPM) provides leadership on ${customer.name}'s PM side: scheduling and planning, and is empowered to make or escalate implementation decisions.`,
    },
    {
      title: 'Administrator',
      customerLabel: customer.name.toUpperCase(),
      body: `Responsible for overseeing system configurations and assuming ownership of all configuration tasks at the end of the project. Will be responsible for the ongoing administration of the ${engagementName} environment.`,
    },
    {
      title: 'Business Process Owners',
      customerLabel: customer.name.toUpperCase(),
      body: 'Responsible for approving business process flows for each department within their functional area.',
    },
    {
      title: 'Technical Coordinator',
      customerLabel: customer.name.toUpperCase(),
      body: 'Responsible for data migration (import/export), data cleansing, source-system reconciliation, master-data consolidation, and customization-related coordination.',
    },
  ];

  // ─── Page 9 — Methodology ─────────────────────────────────────────
  const methodPhases = [
    {
      num: '01',
      name: 'Initiate',
      subtitle: 'Project Planning',
      body: `We collaborate with ${customer.name} to understand goals, processes, and constraints. The PMs from both sides form the implementation team, plan the project, and run a kickoff with the entire team to align on objectives.`,
      deliverableLabel: 'Deliverables',
      deliverable:
        'Project kickoff meetings · Project planning & team formation · Requirement documents.',
    },
    {
      num: '02',
      name: 'Design',
      subtitle: 'Solution Document',
      body: `We present the solution on paper before any configuration begins. The Solution Document includes ${customer.name}'s process flows, role definitions, screenshots of key forms, and the financial impact for each transaction.`,
      deliverableLabel: 'Deliverables',
      deliverable: 'Solution Document & Master Data Gathering Templates.',
    },
    {
      num: '03',
      name: 'Configure',
      subtitle: `${engagementName} System`,
      body: `We configure the system to ${customer.name}'s requirements and run delivery sessions to transfer knowledge to the client team. These sessions surface adjustments, which are made iteratively until the client team formally accepts the configuration.`,
      deliverableLabel: '',
      deliverable: '',
    },
    {
      num: '04',
      name: 'Validate',
      subtitle: 'Business Processes',
      body: 'Validation confirms that the configured system aligns with the requirements documented in the Solution Document and the delivery sessions. Acceptance testing is the final quality control step.',
      deliverableLabel: 'Milestone Deliverable',
      deliverable: 'Pass the User Acceptance Test.',
    },
    {
      num: '05',
      name: 'Deploy',
      subtitle: 'Processes & Data',
      body: 'Deployment is the culmination of the prior phases. Opening balances are loaded into the system and any static data loaded earlier is entered manually. End-user training begins, and the focus shifts to processing data flows in the live system.',
      deliverableLabel: 'Milestone Deliverable',
      deliverable: `End-User Training Material. ${customer.name} is eligible for one month of post-go-live support.`,
    },
    {
      num: '06',
      name: 'Optimize',
      subtitle: 'Ongoing Improvements',
      body: "After Go-Live, the project team's focus shifts. As users adopt the system, new customizations or functional extensions may be identified. The Optimize phase fine-tunes the configuration and frames the roadmap for future phases or enhancements.",
      deliverableLabel: '',
      deliverable: '',
    },
  ];

  // ─── Page 10 — Boundaries & assumptions ───────────────────────────
  const outOfScope = {
    left: [
      'Hardware, network appliances, NetSuite licenses, or other equipment requiring procurement, installation, configuration, or support.',
      'Operating system procurement, installation, configuration, or support.',
      'Site or civil work preparation.',
      'Any non-NetSuite-standard features or functions not listed in the Scope of Work.',
      'Development of new non-standard reports, forms, applications, or workflow processes not listed.',
    ],
    right: [
      'Customization of standard reports, forms, applications, or workflow processes not listed.',
      'Integration or interface with any third-party system or software not listed.',
      'Data conversion or migration from hard copies or legacy systems not listed.',
      'Any other service or deliverable not explicitly listed in the Scope of Work.',
    ],
  };
  const projectAssumptions = [
    'All project work — development, testing, and support sessions — may be performed remotely.',
    'The proposed solution is cloud-based, built on the platform.',
    `Key members of <strong style="color:var(--xl-teal)">${customer.name}'s</strong> staff must be allocated to the project full-time during implementation. Failure to do so may significantly impact the timeframe.`,
    `<strong style="color:var(--xl-teal)">${customer.name}</strong> will provide all required data, documentation, and information requested by ${firm.displayName}, in soft copy or as otherwise agreed. Training will be provided for all project roles.`,
    'Project working calendar is 5 days a week, 8 hours per day. Weekend work may occur for urgent cases.',
    'A reduced country, company, or legal entity not listed in the Scope of Work will be subject to additional charges.',
    'Both parties will sign a sign-off document at the end of every project stage.',
    `Should any of the assumptions prove incorrect, ${firm.displayName} reserves the right to revise the estimated effort on the terms of this proposal. Additional assumptions may be identified during the Define phase and agreed mutually.`,
  ];

  // ─── Page 11 — Escalation & change ────────────────────────────────
  const escalationSteps = [
    {
      num: '01',
      title: 'Escalation Request',
      body: 'Definition of escalation scope and statement, including entry criteria that qualify the escalation and the stakeholders involved.',
    },
    {
      num: '02',
      title: 'Assessment',
      body: 'PMs from both parties validate scope and entry criteria, then agree on a resolution strategy. The plan is communicated to the Action Owner with a due date.',
    },
    {
      num: '03',
      title: 'Handling',
      body: 'Severe escalations have dedicated resources allocated for ownership, tracking, and resolution. If progress stalls, the issue is referred to the project Escalation Matrix.',
    },
    {
      num: '04',
      title: 'Termination',
      body: 'After resolution, a Root Cause Analysis is performed and observations recorded. Findings are shared to prevent recurrence and inform the improvement plan.',
    },
  ];
  const changeControl = [
    `If <strong>${firm.displayName}</strong> wishes to change the scope of services, it will prepare a written Change Request and submit it to <strong style="color:var(--xl-teal)">${customer.name}</strong>.`,
    `If <strong style="color:var(--xl-teal)">${customer.name}</strong> wishes to change the scope, it will notify ${firm.displayName} in writing with a description and reasons. ${firm.displayName} will provide an estimate of the effort required to evaluate the request, including any feasibility study where applicable.`,
    `Once the parties agree on compensation for preparing the Change Request, ${firm.displayName} will prepare it as soon as reasonably practicable, having regard to the nature of the request and any timing requirements expressed by <strong style="color:var(--xl-teal)">${customer.name}</strong>.`,
  ];

  // ─── Page 12 — Commercial ─────────────────────────────────────────
  const grandTotalLabel = totalCents > 0 ? formatCurrency(totalCents) : '{Total Fee}';
  const commercialLines =
    lines.length > 0
      ? lines.map((l) => ({
          label: l.label,
          description: `Enhancement & activation per the Scope of Work — ${l.qty} working unit(s).`,
          totalLabel: formatCurrency(l.lineTotalCents),
        }))
      : [
          {
            label: `${engagementName} Implementation`,
            description:
              'Enhancement & activation of in-scope modules per the Scope of Work.',
            totalLabel: '{Total Fee}',
          },
        ];
  const paymentSchedule = [
    { pct: '30%', when: 'Upon contracting' },
    { pct: '20%', when: 'Upon Solution Document acceptance' },
    { pct: '30%', when: 'Upon end-user training completion' },
    { pct: '20%', when: '30 days after Go-Live' },
  ];
  const termsConditions = [
    'Invoices are due upon receipt.',
    'Two-week mobilization period required from date of collecting the first approved invoice.',
    'Prices are exclusive of any taxes (VAT, withholding, etc.).',
    'Out-of-scope services billed at <strong>$250 / day</strong>.',
    'Activities conducted outside Egypt billed at <strong>$450 / day</strong>.',
  ];
  const includedCards = [
    {
      title: 'Configuration',
      body: `Activation & configuration of all in-scope ${engagementName} modules per the Scope of Work.`,
    },
    {
      title: 'Training',
      body: 'End-user training delivery and training material for the in-scope functional areas.',
    },
    {
      title: 'Hypercare',
      body: 'One month of post-go-live support for issue resolution and stabilization.',
    },
  ];
  const validUntilLabel = formatDate(addDays(new Date().toISOString(), 14));

  const ctx = {
    cssText: TEMPLATE_CSS,
    firmName: firm.displayName,
    firmLogoUrl: branding?.logoUrl ?? null,
    firmWebsite: 'www.example.com',
    firmEmail: branding?.supportEmail ?? 'info@example.com',
    partnerLabel,
    partnerLogoUrl: null,
    customerName: customer.name,
    engagementName,
    issuedOnLabel: formatDate(new Date().toISOString()),
    letterSubject: `${firm.displayName} Professional Services Proposal — ${engagementName} Implementation`,
    tocRows: TOC_ROWS,
    preparedByName: input.preparedByName ?? firm.displayName,
    // Phase 79.C.2 content blocks.
    exec,
    whyCards,
    modulesInScope,
    scopeIn,
    scopeOut,
    plan,
    deliveryPhases,
    firmTeamRoles,
    clientTeamRoles,
    methodPhases,
    outOfScope,
    projectAssumptions,
    escalationSteps,
    changeControl,
    commercialLines,
    grandTotalLabel,
    paymentSchedule,
    termsConditions,
    includedCards,
    validUntilLabel,
  };

  const html = compiledTemplate(ctx);
  return withPage(async (page) => {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await (document as Document & { fonts: { ready: Promise<unknown> } }).fonts.ready;
    });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    return Buffer.from(pdf);
  });
}
