/**
 * Audit wave 2 design tests: status tones, density, error categories, accessibility helpers, responsive layouts,
 * information architecture, permission scopes, atomic edits and guided workflows.
 */
import { DENSITY, BRAND_RULES, STATUS_TONE_KEYS, toneColorKey, spacingFor, typeFor, TYPE_ROLES } from '../../../src/design/system';
import { AGENT_STATUS_META, AGENT_STATUS_ORDER, SHELLY_STATE_META, statusFromPhase, statusLabel, usesWorkingAttire, type AgentStatus } from '../../../src/design/shellyStates';
import { ERROR_CATEGORIES, classifyError, errorLine, formatStageTrace } from '../../../src/design/errorUx';
import { a11yButton, a11yHeader, fitsLines, focusOrder, hitSlopFor, supportedFontScale, valueLabel } from '../../../src/design/a11y';
import { planResponsiveLayout } from '../../../src/design/responsive';
import { DESTINATION_HOME, HOME_AREAS, areaForFeature, homeArea, sharedFeatureWords } from '../../../src/design/informationArchitecture';
import { PERMISSION_SCOPES, hasScopes, scopeSummary, scopesForRisk, scopesForTool } from '../../../src/design/permissions';
import { GUIDED_WORKFLOWS, missingPrerequisites, missingWorkflowTools, workflowById, workflowChatParams, workflowReadiness } from '../../../src/design/guidedWorkflows';
import { SIZES, SPACING } from '../../../src/design/tokens';
import { COLORS_LIGHT } from '../../../src/theme/palettes';

describe('design system tokens (H04)', () => {
  it('uses theme colour keys for every status tone', () => {
    for (const key of Object.values(STATUS_TONE_KEYS)) expect(COLORS_LIGHT).toHaveProperty(key);
    expect(toneColorKey('error')).toBe('error');
    expect(toneColorKey('accent')).toBe('primary');
  });
  it('offers density levels and type roles', () => {
    expect(Object.keys(DENSITY)).toEqual(['compact', 'comfortable', 'spacious']);
    expect(spacingFor('md', 'compact')).toBeLessThan(spacingFor('md', 'comfortable'));
    expect(spacingFor('md', 'spacious')).toBeGreaterThan(spacingFor('md', 'comfortable'));
    expect(typeFor('sectionTitle')).toBeDefined();
    expect(Object.values(TYPE_ROLES).length).toBeGreaterThan(4);
    expect(BRAND_RULES.maxHeaderMarkSize).toBeLessThanOrEqual(32);
  });
});

describe('Shelly states (H05)', () => {
  it('maps every state to text, a tone and a pose', () => {
    expect(AGENT_STATUS_ORDER).toEqual(['idle', 'thinking', 'reading', 'writing', 'working', 'approval', 'paused', 'offline', 'error', 'done']);
    for (const status of AGENT_STATUS_ORDER) {
      const meta = AGENT_STATUS_META[status];
      expect(meta.label.length).toBeGreaterThan(1);
      expect(meta.hint.length).toBeGreaterThan(5);
      expect(meta.variant.length).toBeGreaterThan(2);
      expect(statusLabel(status)).toBe(meta.label);
      // The short status table is derived from the 18-state table, so shared states always agree.
      expect(meta.label).toBe(SHELLY_STATE_META[status].label);
      expect(meta.variant).toBe(SHELLY_STATE_META[status].variant);
      expect(meta.tone).toBe(SHELLY_STATE_META[status].tone);
    }
  });
  it('uses working attire only in active working states', () => {
    const active: AgentStatus[] = ['thinking', 'reading', 'writing', 'working'];
    const resting: AgentStatus[] = ['idle', 'error', 'approval', 'offline', 'paused', 'done'];
    expect(active.every(usesWorkingAttire)).toBe(true);
    expect(resting.some(usesWorkingAttire)).toBe(false);
  });
  it('maps live progress phases to a status', () => {
    expect(statusFromPhase('Reading the page')).toBe('reading');
    expect(statusFromPhase('Waiting for approval')).toBe('approval');
    expect(statusFromPhase('Paused')).toBe('paused');
    expect(statusFromPhase('Done')).toBe('done');
    expect(statusFromPhase(null)).toBe('idle');
    expect(statusFromPhase('Running a tool')).toBe('working');
    expect(statusFromPhase('Coding the patch')).toBe('working');
    expect(statusFromPhase('Searching the web')).toBe('reading');
    expect(statusFromPhase('Needs attention')).toBe('approval');
  });
});

describe('error UX (H18)', () => {
  it('classifies common failures and explicit categories', () => {
    expect(classifyError('Network request failed').category).toBe('network');
    expect(classifyError('Permission denied for this folder').category).toBe('permission');
    expect(classifyError('The model ran out of memory').category).toBe('model');
    expect(classifyError('Missing required parameter: url').category).toBe('input');
    expect(classifyError('The file could not be saved').category).toBe('storage');
    expect(classifyError('Unexpected problem').category).toBe('unknown');
    expect(classifyError('anything', { status: 403 }).category).toBe('permission');
    expect(classifyError('anything', { status: 503 }).category).toBe('network');
    expect(classifyError('anything', { category: 'tool' }).category).toBe('tool');
    expect(Object.keys(ERROR_CATEGORIES)).toHaveLength(7);
  });
  it('builds a stage trace and report line', () => {
    expect(formatStageTrace(['model', ' ', 'tool', 'save'])).toBe('model > tool > save');
    expect(errorLine('Timed out', { stage: 'fetch' })).toBe('[Connection problem at fetch] Timed out');
  });
});

describe('accessibility helpers (H19)', () => {
  it('computes hit slop so small controls still have a 48dp target', () => {
    expect(hitSlopFor(24).top).toBe(12);
    expect(hitSlopFor(48).top).toBe(0);
    expect(hitSlopFor(24, false).top).toBe(4);
  });
  it('returns screen reader props and focus order', () => {
    expect(a11yButton('Send', 'Sends the reply')).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Send', accessibilityHint: 'Sends the reply' });
    expect(a11yHeader('Projects').accessibilityRole).toBe('header');
    expect(valueLabel('Battery', 80)).toBe('Battery: 80');
    expect(valueLabel('Battery', null)).toBe('Battery');
    expect(focusOrder(['a', 'b', 'c'], ['c', 'x'])).toEqual(['c', 'a', 'b']);
    expect(fitsLines('short', 2, { charsPerLine: 20 })).toBe(true);
    expect(fitsLines('a very long line of text', 1, { charsPerLine: 10 })).toBe(false);
    expect(supportedFontScale(2)).toBe(true);
    expect(supportedFontScale(3)).toBe(false);
  });
});

describe('responsive layout (H03)', () => {
  it('chooses columns for phones, tablets and desktop windows', () => {
    expect(planResponsiveLayout({ width: 390, height: 844 })).toMatchObject({ widthClass: 'compact', columns: 1, readableMax: null });
    expect(planResponsiveLayout({ width: 1280, height: 800 })).toMatchObject({ widthClass: 'large', columns: 2 });
    expect(planResponsiveLayout({ width: 1700, height: 1000 })).toMatchObject({ widthClass: 'extraLarge', columns: 3 });
  });
  it('handles folds and the on-screen keyboard', () => {
    const book = { state: 'halfOpened' as const, orientation: 'vertical' as const, isSeparating: true, bounds: { left: 400, top: 0, width: 0, height: 800 } };
    expect(planResponsiveLayout({ width: 800, height: 900, fold: book }).columns).toBe(2);
    const tabletop = { ...book, orientation: 'horizontal' as const };
    expect(planResponsiveLayout({ width: 800, height: 900, fold: tabletop }).posture).toBe('tabletop');
    expect(planResponsiveLayout({ width: 800, height: 900, fold: tabletop }).columns).toBe(1);
    const keyboard = planResponsiveLayout({ width: 1280, height: 500, keyboardVisible: true, keyboardHeight: 300 });
    expect(keyboard.compactHeight).toBe(true);
    expect(keyboard.columns).toBe(1);
    expect(keyboard.keyboardInset).toBe(300);
    expect(keyboard.gutter).toBe(SPACING.xs);
  });
});

describe('information architecture (H01)', () => {
  it('gives each feature one home and maps shell destinations', () => {
    expect(HOME_AREAS.map((area) => area.id)).toEqual(['home', 'chats', 'projects', 'agents', 'work', 'files', 'models', 'tools', 'settings']);
    expect(Object.keys(DESTINATION_HOME).sort()).toEqual(['agents', 'artifacts', 'chats', 'home', 'more', 'projects', 'settings', 'tasks', 'tools']);
    expect(DESTINATION_HOME.artifacts).toBe('files');
    expect(DESTINATION_HOME.tasks).toBe('work');
    expect(areaForFeature('tasks')?.id).toBe('work');
    expect(areaForFeature('model')?.id).toBe('models');
    expect(areaForFeature('zzz-unknown')).toBeUndefined();
    expect(homeArea('files').label).toBe('Files');
    expect(sharedFeatureWords()).toEqual([]);
  });
});

describe('permission scopes (H24)', () => {
  it('separates read, modify, send, execute, delete and finance', () => {
    expect(Object.keys(PERMISSION_SCOPES)).toEqual(['read', 'modify', 'send', 'execute', 'delete', 'finance']);
    expect(scopesForRisk('read')).toEqual(['read']);
    expect(scopesForRisk('edit')).toEqual(['modify']);
    expect(scopesForRisk('execute')).toEqual(['execute']);
    expect(scopesForRisk('send')).toContain('send');
  });
  it('adds delete and finance scopes from the action name', () => {
    expect(scopesForTool('delete_file', 'write')).toContain('delete');
    expect(scopesForTool('pay_invoice', 'send')).toEqual(expect.arrayContaining(['send', 'finance']));
    expect(scopesForTool('browse_read', 'read')).toEqual(['read']);
    expect(hasScopes(['read', 'modify'], ['read'])).toBe(true);
    expect(hasScopes(['read'], ['read', 'delete'])).toBe(false);
    expect(scopeSummary(['modify', 'send', 'modify'])).toBe('Modify, Send');
    expect(PERMISSION_SCOPES.finance.destructive).toBe(true);
  });
});

describe('guided workflows (H29)', () => {
  it('offers five workflows with prerequisites and permissions', () => {
    expect(GUIDED_WORKFLOWS.map((w) => w.id)).toEqual(['research', 'coding', 'documents', 'agent-team', 'bank-statement']);
    for (const workflow of GUIDED_WORKFLOWS) {
      expect(workflow.title.length).toBeGreaterThan(3);
      expect(workflow.steps.length).toBeGreaterThanOrEqual(3);
      expect(workflow.starter.length).toBeGreaterThan(3);
      expect(workflow.scopes.length).toBeGreaterThan(0);
    }
  });
  it('reports exactly what is missing and does not block on switched-off tools', () => {
    const research = workflowById('research');
    const empty = { tools: [], hasModel: false, hasProject: false, agents: 0 };
    const missing = missingPrerequisites(research, empty);
    expect(missing).toEqual(['Download and select a model']);
    expect(workflowReadiness(research, empty).ready).toBe(false);
    const ready = { tools: [], hasModel: true, hasProject: false, agents: 1 };
    expect(workflowReadiness(research, ready)).toEqual({ ready: true, missing: [] });
    expect(missingWorkflowTools(research, ready)).toEqual(['web_search', 'read_url', 'deep_research']);
    expect(workflowReadiness(workflowById('research'), { ...ready, tools: ['web_search', 'read_url', 'deep_research'] }).ready).toBe(true);
    expect(workflowReadiness(workflowById('coding'), ready).ready).toBe(true);
    expect(workflowReadiness(workflowById('bank-statement'), ready).ready).toBe(true);
    expect(workflowReadiness(workflowById('agent-team'), { ...ready, agents: 1 }).missing).toEqual(['Have at least two agents available']);
    expect(workflowReadiness(workflowById('agent-team'), { ...ready, agents: 2 }).ready).toBe(true);
    expect(workflowReadiness(workflowById('documents'), ready).missing).toEqual(['Open or create a project']);
    expect(workflowReadiness(workflowById('documents'), { ...ready, hasProject: true }).ready).toBe(true);
  });
  it('starts a workflow with its tools added for that chat only', () => {
    const research = workflowById('research');
    expect(workflowChatParams(research)).toEqual({ starter: research.starter, scopedTools: ['web_search', 'read_url', 'deep_research'] });
    const team = workflowById('agent-team');
    expect(workflowChatParams(team)).toEqual({ starter: team.starter });
  });
  it('uses real tool ids', () => {
    const { AVAILABLE_TOOLS } = require('../../../src/services/tools/registry');
    const ids = new Set(AVAILABLE_TOOLS.map((tool: { id: string }) => tool.id));
    for (const workflow of GUIDED_WORKFLOWS) for (const toolId of workflow.tools) expect(ids.has(toolId)).toBe(true);
    expect(SIZES.touchTarget).toBe(48);
  });
});
