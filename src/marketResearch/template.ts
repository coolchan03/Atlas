/**
 * Market Research starter template (S3-02). It reuses the existing research project kind, documents, Statistics,
 * CSV editor, Code Sandbox, Presentations and Hypothesis Lab. No second engine and no new project kind are added.
 * Pure data and helpers, so the template, the start card and the tests share one definition.
 */
import type { Project } from '../types';

export const MARKET_RESEARCH_PROJECT_ID = 'market-research-starter';
export const MARKET_RESEARCH_PROJECT_NAME = 'Market Research';
export const MARKET_RESEARCH_ICON = 'trending-up';
export const MARKET_RESEARCH_PROTOCOL_FILE = 'Research protocol.md';

/** Shown in the project page and in the start card. Short on purpose. */
export const MARKET_RESEARCH_PROTOCOL_STEPS: readonly string[] = [
  'Write the hypothesis, prediction, population, period, sources, baseline and success rules before you look at results.',
  'Import your own data and record where it came from, when it was published, its revision and what is missing.',
  'Start with a simple baseline. Test on later time periods only, with no future data in training.',
  'Paper only: no broker, no real orders and no money decisions. A failed hypothesis is a valid result.',
];

/** Starting instructions for chats in this project. They extend the research kind; they do not replace its agents. */
export const MARKET_RESEARCH_INSTRUCTIONS = [
  'You are a careful market research partner in this Market Research project. Use the project documents first and name the source behind each figure.',
  'Before any evaluation, make the person record: the hypothesis, a testable prediction, the asset universe or population, the time period, data sources, a simple baseline and success criteria. If one is missing, ask for it and do not evaluate yet.',
  'Record data source, retrieval time, revision or as-of date, license and missingness. Macro data is used only as it was actually released at that date. Do not invent missing quotes, holidays, prices or revisions. Avoid default reliance on unstable free-data scraping and never harvest paid or unlicensed sets.',
  'Use a simple baseline first: linear or ridge regression, logistic models for events, moving averages or a naive benchmark. Use a time-ordered split and walk-forward retraining. Never use future data in training, and keep train, validation and holdout results separate.',
  'For trading ideas use only a paper backtest. No broker connection, no real trade placement, no margin, leverage or custody of funds. Report net returns, drawdown, Sharpe with its caveats, turnover and trading costs or slippage against buy-and-hold. Note sensitivity, multiple-testing and survivorship limits.',
  'For macro and valuation work report out-of-sample error (MAE, RMSE or MAPE where it fits), directional accuracy and interval coverage where it fits. Separate what the data shows from what you infer.',
  'A failed hypothesis is a valid result; say so plainly. Save the research manifest (data hash, transform settings, code or app version, parameters, environment and evaluation dates) and keep the report editable.',
  'Mark uncertain or AI-written content clearly. Do not present research as investment advice or guarantee any financial result.',
].join(' ');

/** Text written into the project as a document, so the protocol stays beside the data and chats. */
export const MARKET_RESEARCH_PROTOCOL_DOC = [
  '# Research protocol',
  '',
  'Complete this before you evaluate a hypothesis. The Hypothesis Lab uses these fields.',
  '',
  '## 1. Hypothesis and prediction',
  '- Hypothesis:',
  '- Testable prediction:',
  '- Type: markets / macroeconomics / valuation',
  '',
  '## 2. Scope set in advance',
  '- Asset universe or population:',
  '- Time period:',
  '- Data sources:',
  '- Simple baseline:',
  '- Success criteria:',
  '',
  '## 3. Data log',
  '| Source | Retrieved at | Revision or as-of | License | Missing data | Notes |',
  '|---|---|---|---|---|---|',
  '',
  '## 4. Evaluation plan',
  '- Split: train / validation / holdout, in time order',
  '- Walk-forward or retraining window:',
  '- Costs, slippage and turnover assumptions (paper only):',
  '- Sensitivity checks:',
  '',
  '## 5. Result (editable)',
  '- Out-of-sample error, directional accuracy, calibration or coverage:',
  '- Net returns, drawdown, Sharpe, turnover and costs (paper only):',
  '- Baseline comparison:',
  '- What failed or is uncertain:',
  '- What would change the conclusion:',
  '',
  'Paper only. No broker connection and no real trades.',
  '',
  '## 6. Research manifest',
  '- Data hash:',
  '- Transform config and app version:',
  '- Parameters:',
  '- Environment:',
  '- Evaluation dates:',
].join('\n');

export interface MarketResearchLink {
  id: string;
  title: string;
  description: string;
  icon: string;
  screen: string;
  params?: Record<string, unknown>;
}

/**
 * Links shown in the start card. Each opens an existing screen (or the Hypothesis Lab route that Stage 3 adds).
 * `projectId` is passed when known so files, artifacts and knowledge open inside this project.
 */
export function marketResearchLinks(projectId?: string): MarketResearchLink[] {
  return [
    { id: 'hypothesis', title: 'Hypothesis Lab', description: 'Write the protocol first, import a CSV, run a baseline and walk-forward test, and save a reproducible report. Paper only.', icon: 'target', screen: 'HypothesisLab', ...(projectId ? { params: { projectId } } : {}) },
    { id: 'statistics', title: 'Statistics', description: 'Summarise imported data, fit models and export results.', icon: 'bar-chart-2', screen: 'Statistics' },
    { id: 'data', title: 'Data cleaning and CSV editor', description: 'Inspect, clean and fix tables before a test. XLSX files come in through your own files.', icon: 'grid', screen: 'DocumentsData', params: { tab: 'sheet' } },
    { id: 'notebook', title: 'Notebook and code sandbox', description: 'Run Python or TypeScript notebooks on Windows. On Android, JavaScript runs on the device; heavier paper tests stay on Windows.', icon: 'terminal', screen: 'CodeSandbox' },
    { id: 'reports', title: 'Reports and slides', description: 'Turn the saved result into an editable report or slide deck.', icon: 'monitor', screen: 'Presentations' },
    { id: 'saved', title: 'Saved research files', description: 'Open reports, charts, datasets and exports kept in this project.', icon: 'folder', screen: 'Artifacts', ...(projectId ? { params: { projectId } } : {}) },
    { id: 'notes', title: 'Research notes and sources', description: 'Keep the protocol, findings and source notes beside the chat.', icon: 'book-open', screen: projectId ? 'KnowledgeBase' : 'KnowledgeLibrary', ...(projectId ? { params: { projectId } } : {}) },
  ];
}

/** The fields passed to the project store when the starter is created. */
export const MARKET_RESEARCH_TEMPLATE = {
  id: MARKET_RESEARCH_PROJECT_ID,
  name: MARKET_RESEARCH_PROJECT_NAME,
  description: 'Test market, macro and valuation hypotheses on paper. Record the protocol first, use your own data, and keep the report and manifest.',
  systemPrompt: MARKET_RESEARCH_INSTRUCTIONS,
  kind: 'research' as const,
  iconName: MARKET_RESEARCH_ICON,
  citeBooks: true,
  verifiedAnswers: true,
  toolPreset: 'act' as const,
};

/** True when the project is a Market Research starter project (id match, or the template's icon with its name). */
export function isMarketResearchProject(project: Pick<Project, 'id' | 'name' | 'iconName'> | null | undefined): boolean {
  if (!project) return false;
  return project.id === MARKET_RESEARCH_PROJECT_ID;
}

/** Short honest note shown when a model is not installed; the Hypothesis Lab works without one. */
export const MARKET_RESEARCH_MODEL_NOTE =
  'The starter links and the Hypothesis Lab work offline. A local model is optional for chat help and for suggesting research sources.';
