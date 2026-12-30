import { execFileSync } from 'child_process';
import * as path from 'path';
import { listDestinations, listSettings, searchEverything } from '../../../src/search/searchIndex';
import { findElement, highlightOnPage } from '../../../src/search/findOnPage';

const empty = { conversations: [], projects: [], models: [] };

describe('home search covers the whole app', () => {
  it('the settings list is up to date with the screens', () => {
    const root = path.join(__dirname, '..', '..', '..');
    expect(() => execFileSync('node', [path.join(root, 'scripts', 'build-settings-index.cjs'), '--check'], { stdio: 'pipe' })).not.toThrow();
  });

  it('finds single settings and says which page they are on', () => {
    const hit = searchEverything('passphrase lock', empty, 20).find((h) => h.kind === 'setting');
    expect(hit).toMatchObject({ title: 'Passphrase Lock', route: 'SecuritySettings', detail: 'In Security & PIN' });
    const text = searchEverything('text size', empty, 20).find((h) => h.kind === 'setting');
    expect(text?.route).toBe('Appearance');
    const heat = searchEverything('heat guard', empty, 20).find((h) => h.kind === 'setting');
    expect(heat).toMatchObject({ route: 'Main', params: { screen: 'SettingsTab' } });
  });

  it('leaves out settings on pages that need one item to open', () => {
    expect(listSettings().some((s) => s.route === 'AgentEdit' || s.route === 'ProjectEdit')).toBe(false);
    expect(listSettings().length).toBeGreaterThan(100);
  });

  it('every page a person can open with no item is searchable', () => {
    const fs = require('fs');
    const root = path.join(__dirname, '..', '..', '..');
    const nav = fs.readFileSync(path.join(root, 'src/navigation/AppNavigator.tsx'), 'utf8');
    const extra = fs.readFileSync(path.join(root, 'src/extraScreens.ts'), 'utf8');
    const names = [...nav.matchAll(/RootStack\.Screen name="(\w+)"/g), ...extra.matchAll(/name: '(\w+)'/g)].map((m: RegExpMatchArray) => m[1]);
    // Screens that need an item (a chat, a project, a lesson) or are not places to go (the editor, sign-up, share sheet).
    const notPages = new Set(['Main', 'Onboarding', 'Search', 'Chat', 'Compose', 'Share', 'HowTo', 'AccountingImport', 'BriefingPaper', 'CodePreview',
      'CpaExam', 'DocumentPreview', 'KnowledgeBase', 'Lesson', 'Listening', 'Practice', 'ProjectChats', 'ProjectDocument', 'RecordingDetail',
      'Study', 'TeamDetail', 'TopicBoard', 'TopicSquare', 'VacationGame', 'LessonCards', 'ProjectDetail', 'ProjectEdit', 'AgentEdit', 'ModelTest',
      'QualityChecklist', 'VoiceLab',
      // Opens the combined Statistics and Hypothesis Lab, which is listed under HypothesisLab.
      'Statistics']);
    const all = new Set(listDestinations().map((d) => d.route));
    const missing = names.filter((n) => !notPages.has(n) && !all.has(n))
      .filter((n) => require('../../../src/platform/featureSupport').isScreenShown(n));
    expect(missing).toEqual([]);
    for (const tab of ['HomeTab', 'ChatsTab', 'ProjectsTab', 'ModelsTab', 'SettingsTab']) {
      expect(listDestinations().some((d) => (d.params as { screen?: string } | undefined)?.screen === tab)).toBe(true);
    }
  });

  it('a chat found by what was said opens at that message, and counts the matches', () => {
    const conversations = [{ id: 'c1', title: 'Trip', messages: [
      { role: 'user', content: 'What about the ferry times?' }, { role: 'assistant', content: 'The ferry leaves at 9.' }] }];
    const hit = searchEverything('ferry', { ...empty, conversations }, 6).find((h) => h.kind === 'chat');
    expect(hit?.params).toEqual({ conversationId: 'c1', find: 'ferry' });
    expect(hit?.detail).toMatch(/^2 matches\. /);
    const byTitle = searchEverything('trip', { ...empty, conversations }, 6).find((h) => h.kind === 'chat');
    expect(byTitle?.params).toEqual({ conversationId: 'c1' });
  });
});

describe('find on page', () => {
  const makeDoc = (texts: string[]) => {
    const els = texts.map((t) => ({ text: t, el: { scrollIntoView: jest.fn(), style: { outline: '' } as Record<string, string>, getClientRects: () => ({ length: 1 }) } }));
    let i = 0;
    return { els, doc: { body: {}, createTreeWalker: () => ({ nextNode: () => { const e = els[i++]; return e ? { textContent: e.text, parentElement: e.el } : null; } }) } };
  };
  it('finds the exact words first and scrolls to them', () => {
    jest.useFakeTimers();
    const { els, doc } = makeDoc(['Text size and spacing', 'Text  size']);
    expect(findElement('text size', doc)).toBe(els[1].el);
    const again = makeDoc(['Text size and spacing', 'Text  size']);
    expect(highlightOnPage('Text size', again.doc)).toBe(true);
    expect(again.els[1].el.scrollIntoView).toHaveBeenCalled();
    expect(again.els[1].el.style.outline).toMatch(/solid/);
    jest.advanceTimersByTime(2500);
    expect(again.els[1].el.style.outline).toBe('');
    jest.useRealTimers();
  });
  it('does nothing without a page to search (phones)', () => {
    expect(highlightOnPage('Text size', undefined)).toBe(false);
  });
});
