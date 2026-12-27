/** S3-02 Market Research starter template: protocol, links and safe paper-only wording. */
import {
  MARKET_RESEARCH_INSTRUCTIONS,
  MARKET_RESEARCH_PROJECT_ID,
  MARKET_RESEARCH_PROJECT_NAME,
  MARKET_RESEARCH_PROTOCOL_DOC,
  MARKET_RESEARCH_PROTOCOL_STEPS,
  MARKET_RESEARCH_TEMPLATE,
  isMarketResearchProject,
  marketResearchLinks,
} from '../../../src/marketResearch/template';
import { PROJECT_TYPES } from '../../../src/projects/projectTypes';
import { isProjectIcon } from '../../../src/projects/projectIcons';

describe('Market Research starter template', () => {
  it('uses the existing research kind, a stable id and a real project icon', () => {
    expect(MARKET_RESEARCH_TEMPLATE.id).toBe(MARKET_RESEARCH_PROJECT_ID);
    expect(MARKET_RESEARCH_TEMPLATE.name).toBe(MARKET_RESEARCH_PROJECT_NAME);
    expect(MARKET_RESEARCH_TEMPLATE.kind).toBe('research');
    expect(PROJECT_TYPES.some((t) => t.id === MARKET_RESEARCH_TEMPLATE.kind)).toBe(true);
    expect(isProjectIcon(MARKET_RESEARCH_TEMPLATE.iconName)).toBe(true);
    expect(isMarketResearchProject({ id: MARKET_RESEARCH_PROJECT_ID, name: 'Anything', iconName: 'star' })).toBe(true);
    expect(isMarketResearchProject({ id: 'other', name: MARKET_RESEARCH_PROJECT_NAME, iconName: 'trending-up' })).toBe(false);
    expect(isMarketResearchProject(null)).toBe(false);
  });

  it('records the protocol before evaluation and keeps the rules paper-only', () => {
    expect(MARKET_RESEARCH_PROTOCOL_STEPS.length).toBeGreaterThanOrEqual(4);
    expect(MARKET_RESEARCH_PROTOCOL_STEPS.join(' ')).toMatch(/before you look at results/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/before any evaluation/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/hypothesis/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/time-ordered split/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/future data/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/no broker/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/real trade/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/failed hypothesis is a valid result/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/manifest/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/as-of|as it was actually released/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/uncertain/i);
    expect(MARKET_RESEARCH_INSTRUCTIONS).not.toMatch(/guaranteed|risk-free|we will place/i);
    expect(MARKET_RESEARCH_TEMPLATE.citeBooks).toBe(true);
    expect(MARKET_RESEARCH_TEMPLATE.verifiedAnswers).toBe(true);
  });

  it('includes a starter protocol document with data log and manifest fields', () => {
    for (const heading of ['## 1. Hypothesis and prediction', '## 3. Data log', '## 5. Result (editable)', '## 6. Research manifest']) {
      expect(MARKET_RESEARCH_PROTOCOL_DOC).toContain(heading);
    }
    expect(MARKET_RESEARCH_PROTOCOL_DOC).toMatch(/Paper only\. No broker connection and no real trades\./);
    expect(MARKET_RESEARCH_PROTOCOL_DOC).toMatch(/Data hash:/);
    expect(MARKET_RESEARCH_PROTOCOL_DOC).toMatch(/Walk-forward or retraining window:/);
  });

  it('links to the existing tools without a project, and project files when a project id is known', () => {
    const plain = marketResearchLinks();
    expect(plain.map((l) => l.screen)).toEqual(['HypothesisLab', 'Statistics', 'DocumentsData', 'CodeSandbox', 'Presentations', 'Artifacts', 'KnowledgeLibrary']);
    expect(plain.find((l) => l.id === 'data')?.params).toEqual({ tab: 'sheet' });
    expect(plain.find((l) => l.id === 'artifacts')).toBeUndefined();
    expect(plain.find((l) => l.id === 'saved')?.params).toBeUndefined();

    const scoped = marketResearchLinks('market-research-starter');
    expect(scoped.find((l) => l.id === 'hypothesis')?.params).toEqual({ projectId: 'market-research-starter' });
    expect(scoped.find((l) => l.id === 'saved')?.params).toEqual({ projectId: 'market-research-starter' });
    expect(scoped.find((l) => l.id === 'notes')?.screen).toBe('KnowledgeBase');
    expect(scoped.find((l) => l.id === 'notes')?.params).toEqual({ projectId: 'market-research-starter' });
    for (const link of scoped) {
      expect(link.title.trim()).not.toBe('');
      expect(link.description.trim()).not.toBe('');
      expect(link.title).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    }
    expect(scoped.find((l) => l.id === 'notebook')?.description).toMatch(/Windows/);
  });
});
