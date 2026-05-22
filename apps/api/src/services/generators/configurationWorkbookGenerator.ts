/**
 * Configuration Workbook generator (Pack B — Component 1).
 *
 * Cross-platform — the running record of every configuration decision
 * made during the build, organised per module and signed off by the
 * process owner before each module is considered complete. The licensed
 * module set drives one configuration table per module.
 */

export interface ConfigurationWorkbookInput {
  clientName: string;
  adaptorName?: string;
  licenseEdition?: string | null;
  licenseModules?: ReadonlyArray<string>;
  /** TEXT kickoff.mandate.targetGoLiveDate. */
  targetGoLiveDate?: string | null;
}

export interface ConfigurationWorkbookOutput {
  markdown: string;
}

export function generateConfigurationWorkbook(
  input: ConfigurationWorkbookInput,
): ConfigurationWorkbookOutput {
  const platformLabel =
    (input.adaptorName ?? '').toString().trim().length > 0
      ? (input.adaptorName as string).trim()
      : 'ERP';
  const edition = input.licenseEdition?.trim().length
    ? input.licenseEdition.trim()
    : '_[ASSIGN edition]_';
  const goLive = input.targetGoLiveDate?.trim().length
    ? input.targetGoLiveDate.trim()
    : '_[ASSIGN go-live date]_';
  const modules = (input.licenseModules ?? []).filter(
    (m) => typeof m === 'string' && m.trim().length > 0,
  );
  const moduleList =
    modules.length > 0 ? modules.map((m) => m.trim()) : ['_[ASSIGN module]_'];

  const moduleSections = moduleList
    .map((m, i) =>
      [
        `### 4.${i + 1} ${m}`,
        '',
        '| Setting | Decision | Status | Owner |',
        '|---------|----------|--------|-------|',
        '| _[ASSIGN setting]_ | _[ASSIGN decision]_ | _[Not started]_ | _[ASSIGN]_ |',
        '| _[ASSIGN setting]_ | _[ASSIGN decision]_ | _[Not started]_ | _[ASSIGN]_ |',
        '',
      ].join('\n'),
    )
    .join('\n');

  const signoffRows = moduleList
    .map((m) => `| ${m} | _[ASSIGN process owner]_ | |`)
    .join('\n');

  const markdown = [
    `# Configuration Workbook — ${input.clientName}`,
    '',
    `**Platform:** ${platformLabel}  `,
    `**Edition:** ${edition}  `,
    `**Target go-live:** ${goLive}  `,
    `**Date prepared:** ${new Date().toLocaleDateString()}`,
    '',
    '## 1. Purpose',
    '',
    `This workbook is the running record of every configuration decision made while ` +
      `building the ${platformLabel} solution for ${input.clientName}. Each module has ` +
      'its own table; a module is only "built" once every setting in it is configured ' +
      'and the process owner has signed it off in section 5.',
    '',
    '## 2. How to Use',
    '',
    'One row per configurable setting. The Status column moves through: Not started → ' +
      'In progress → Configured → Signed off. Keep this workbook current — it is the ' +
      'reference the build team, the testers, and the support team all rely on.',
    '',
    '## 3. Status Legend',
    '',
    '- **Not started** — decision not yet made.',
    '- **In progress** — decision made, configuration underway.',
    '- **Configured** — built in the system, awaiting process-owner review.',
    '- **Signed off** — reviewed and accepted by the process owner.',
    '',
    '## 4. Configuration by Module',
    '',
    moduleSections,
    '## 5. Module Sign-Off Log',
    '',
    'Each module is signed off here once every setting in its section 4 table reads ' +
      '"Signed off".',
    '',
    '| Module | Process Owner | Sign-off Date |',
    '|--------|---------------|---------------|',
    signoffRows,
    '',
  ].join('\n');

  return { markdown };
}
