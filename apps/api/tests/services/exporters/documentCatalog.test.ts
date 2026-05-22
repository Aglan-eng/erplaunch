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

  it('fourteen generators are wired up: proposal, sow, kickoff-deck, business-process-document, four go-live docs, two hypercare docs, two UAT docs, and two scoping docs', () => {
    const available = DOCUMENT_CATALOG.filter((d) => d.status === 'available').map((d) => d.id);
    expect(available.sort()).toEqual(
      [
        'business-process-document',
        'cutover-plan',
        'data-migration-plan',
        'golive-checklist',
        'golive-runbook',
        'hypercare-exit-report',
        'hypercare-plan',
        'kickoff-deck',
        'proposal',
        'scope-document',
        'solution-design',
        'sow',
        'uat-signoff',
        'uat-test-plan',
      ].sort(),
    );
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

  it('PROPOSAL has the available proposal generator', () => {
    const docs = documentsForStage('PROPOSAL');
    expect(docs).toHaveLength(1);
    expect(docs[0].id).toBe('proposal');
    expect(docs[0].status).toBe('available');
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

  it('SCOPING has solution-design and scope-document available; fit-gap-analysis still coming-soon', () => {
    const docs = documentsForStage('SCOPING');
    const byId = Object.fromEntries(docs.map((d) => [d.id, d]));
    expect(byId['solution-design']?.status).toBe('available');
    expect(byId['solution-design']?.exportRoute).toBeTruthy();
    expect(byId['scope-document']?.status).toBe('available');
    expect(byId['scope-document']?.exportRoute).toBeTruthy();
    expect(byId['fit-gap-analysis']?.status).toBe('coming-soon');
    expect(byId['fit-gap-analysis']?.exportRoute).toBeNull();
  });

  it('findDocument returns the doc by id or undefined', () => {
    expect(findDocument('proposal')?.name).toBe('Proposal');
    expect(findDocument('nonexistent')).toBeUndefined();
  });
});
