/**
 * Phase 53.2 — document-catalog tests.
 */
import { describe, it, expect } from 'vitest';
import {
  DOCUMENT_CATALOG,
  documentsForStage,
  findDocument,
  stagesWithDocuments,
} from '../../../src/services/exporters/documentCatalog.js';
import { CUSTOMER_STAGES } from '../../../src/db/customer.js';

describe('DOCUMENT_CATALOG', () => {
  it('every entry has a non-empty id, name, description, and matching stage', () => {
    for (const doc of DOCUMENT_CATALOG) {
      expect(doc.id, `id missing for ${doc.name}`).toBeTruthy();
      expect(doc.name).toBeTruthy();
      expect(doc.description).toBeTruthy();
      expect((CUSTOMER_STAGES as readonly string[]).includes(doc.stage)).toBe(true);
    }
  });

  it('document ids are unique across the catalog', () => {
    const ids = new Set<string>();
    for (const doc of DOCUMENT_CATALOG) {
      expect(ids.has(doc.id), `duplicate id ${doc.id}`).toBe(false);
      ids.add(doc.id);
    }
  });

  it('available docs declare an exportRoute; coming-soon docs declare null', () => {
    for (const doc of DOCUMENT_CATALOG) {
      if (doc.status === 'available') expect(doc.exportRoute).toBeTruthy();
      else expect(doc.exportRoute).toBeNull();
    }
  });

  it('thirty-three generators are wired up: previous twenty-nine plus the four Phase 80.1 company-profile stage entries', () => {
    const available = DOCUMENT_CATALOG.filter((d) => d.status === 'available').map((d) => d.id);
    expect(available.sort()).toEqual(
      [
        'build-progress-report',
        'business-process-document',
        'capability-statement',
        'commercial-comparison',
        'company-profile',
        'configuration-workbook',
        'cutover-plan',
        'data-migration-plan',
        'discovery-call-summary',
        'fit-gap-analysis',
        'golive-checklist',
        'golive-runbook',
        'hypercare-exit-report',
        'hypercare-plan',
        'kickoff-deck',
        'monthly-service-report',
        'negotiation-company-profile',
        'proposal',
        'proposal-a4',
        'proposal-company-profile',
        'qualified-capability-statement',
        'qualified-company-profile',
        'qualified-discovery-call-summary',
        'renewal-proposal',
        'renewal-quote',
        'requirements-document',
        'revised-proposal',
        'scope-document',
        'sla-agreement',
        'solution-design',
        'sow',
        'uat-signoff',
        'uat-test-plan',
      ].sort(),
    );
  });

  it('LEAD has both sales documents — all available', () => {
    const docs = documentsForStage('LEAD');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('capability-statement');
    expect(ids).toContain('discovery-call-summary');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('QUALIFIED has both sales documents — all available', () => {
    const docs = documentsForStage('QUALIFIED');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('qualified-capability-statement');
    expect(ids).toContain('qualified-discovery-call-summary');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('LIVE_SLA has both documents — all available', () => {
    const docs = documentsForStage('LIVE_SLA');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('sla-agreement');
    expect(ids).toContain('monthly-service-report');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('DISCOVERY has both documents available: business-process-document and requirements-document', () => {
    const docs = documentsForStage('DISCOVERY');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('business-process-document');
    expect(ids).toContain('requirements-document');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('every non-terminal stage has at least one document defined', () => {
    const stages = stagesWithDocuments();
    // Terminal stages don't need doc templates.
    const terminals = ['LOST', 'CHURNED', 'RENEWED'];
    for (const s of CUSTOMER_STAGES) {
      if (terminals.includes(s)) continue;
      expect(stages.includes(s), `stage ${s} has no documents`).toBe(true);
    }
  });

  it('GOLIVE has the four expected go-live documents — all available', () => {
    const docs = documentsForStage('GOLIVE');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('cutover-plan');
    expect(ids).toContain('golive-checklist');
    expect(ids).toContain('golive-runbook');
    expect(ids).toContain('data-migration-plan');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('PROPOSAL has the slide-deck proposal, the A4 proposal, and the company-profile entry — all available', () => {
    const docs = documentsForStage('PROPOSAL');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('proposal');
    expect(ids).toContain('proposal-a4');
    expect(ids).toContain('proposal-company-profile');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('WON has both the SOW and the kickoff deck — both wired up', () => {
    const docs = documentsForStage('WON');
    const sow = docs.find((d) => d.id === 'sow');
    const kickoff = docs.find((d) => d.id === 'kickoff-deck');
    expect(sow?.status).toBe('available');
    expect(kickoff?.status).toBe('available');
    expect(kickoff?.exportRoute).toBe('kickoff-deck');
  });

  it('HYPERCARE has both hypercare documents — all available', () => {
    const docs = documentsForStage('HYPERCARE');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('hypercare-plan');
    expect(ids).toContain('hypercare-exit-report');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('UAT has both uat documents — all available', () => {
    const docs = documentsForStage('UAT');
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('uat-test-plan');
    expect(ids).toContain('uat-signoff');
    for (const doc of docs) {
      expect(doc.status, `${doc.id} should be available`).toBe('available');
      expect(doc.exportRoute, `${doc.id} should have exportRoute`).toBeTruthy();
    }
  });

  it('SCOPING has all three docs available: solution-design, scope-document, fit-gap-analysis', () => {
    const docs = documentsForStage('SCOPING');
    const byId = Object.fromEntries(docs.map((d) => [d.id, d]));
    for (const id of ['solution-design', 'scope-document', 'fit-gap-analysis']) {
      expect(byId[id]?.status, `${id} should be available`).toBe('available');
      expect(byId[id]?.exportRoute, `${id} should have exportRoute`).toBeTruthy();
    }
  });

  it('findDocument returns the doc by id or undefined', () => {
    expect(findDocument('proposal')?.name).toBe('Proposal');
    expect(findDocument('nonexistent')).toBeUndefined();
  });
});
