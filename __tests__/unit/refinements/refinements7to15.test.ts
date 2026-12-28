import { chooseStableProfile, profileIsCurrent, profilesForDevice, profileKey } from '../../../src/services/performance/localProfile';
import { contextUsage, editConversationSummary, findDuplicateFiles, supportingFileTotals } from '../../../src/services/context/contextStorage';
import { toggleBookmark, searchAttachments, copyInFormat, findAndReplace, pasteAsFile, setMessageOverride } from '../../../src/chatTools/conversationUtilities';
import { normalizeQuickAskSettings, quickAskSubmission, quickAskOnEscape, quickAskOpenInWorkspace } from '../../../src/quick/quickAskPolicy';
import { isMiddleClickClose, dividerWidthAfterDoubleClick, showInFolderCommand, taskbarProgress, trayBehavior, restoreDesktopSession } from '../../../src/windowsHost/desktopConveniences';
import { convertRunToSkill, recheckSkillPermissions, stripSecretsAndPrivatePaths } from '../../../src/workflows/reusable';
import { credentialWarnings, duplicateActions, usageLimitStatus, exportConnectorConfig, suggestMissingConnector } from '../../../src/integrations/maintenance';
import { authorControlSummary, chapterWordCounts, continuityOnlyFindings, criticReport, printPreview } from '../../../src/book/authorControls';
import { resetAppearanceProperty, decorationEnabled, mascotModeFor, compactDensity, shellyActivityClick, motionDurationFor } from '../../../src/theme/polish';

describe('refinement 7: local performance profiles', () => {
  it('picks the best stable config, supports override and invalidates old engine versions', () => {
    const base = { deviceId: 'pixel', modelId: 'gemma', engineVersion: 'v1', now: 5 };
    const trials = [
      { configId: 'cpu4', tokensPerSec: 10, samples: [10, 11, 9] },
      { configId: 'gpu', tokensPerSec: 20, samples: [20, 19, 21] },
      { configId: 'bad', tokensPerSec: 30, samples: [5, 30, 60] },
    ];
    expect(chooseStableProfile({ ...base, trials: trials.slice(0, 2) })).toBeNull();
    const best = chooseStableProfile({ ...base, trials })!;
    expect(best.configId).toBe('gpu');
    expect(best.median).toBe(20);
    expect(best.worst).toBe(19);
    expect(profileIsCurrent(best, 'pixel', 'gemma', 'v1')).toBe(true);
    expect(profileIsCurrent(best, 'pixel', 'gemma', 'v2')).toBe(false);
    expect(profilesForDevice([best], 'pixel', 'gemma', 'v2')).toEqual([]);
    expect(chooseStableProfile({ ...base, trials, overrideConfigId: 'cpu4' })!.configId).toBe('cpu4');
    expect(chooseStableProfile({ ...base, trials, overrideConfigId: 'missing' })).toBeNull();
    expect(best.key).toBe(profileKey('pixel', 'gemma', 'v1'));
  });
});

describe('refinement 8: context and storage', () => {
  it('splits usage, edits summaries, totals files and finds duplicates', () => {
    const usage = contextUsage({
      contextTokens: 1000,
      attachments: [{ id: 'a', label: 'report.pdf', chars: 400 }],
      memory: [{ id: 'm', label: 'memory', chars: 200 }],
      conversation: [{ id: 'c', label: 'chat', chars: 1200 }],
    });
    expect(usage.totals).toEqual({ chars: 1800, tokens: 450, percent: 45 });
    expect(usage.parts[0].tokens).toBe(100);
    expect(editConversationSummary('old', '  new summary  ')).toBe('new summary');
    expect(supportingFileTotals([{ name: 'a', size: 10 }, { name: 'b', size: 30 }])).toEqual({ count: 2, totalBytes: 40, largest: 'b' });
    expect(findDuplicateFiles([{ name: 'A.pdf', size: 10 }, { name: 'a.pdf', size: 10 }, { name: 'x', size: 1, hash: 'h' }, { name: 'y', size: 2, hash: 'h' }]))
      .toEqual([{ keep: 'A.pdf', duplicates: ['a.pdf'] }, { keep: 'x', duplicates: ['y'] }]);
  });
});

describe('refinement 9: conversation utilities', () => {
  it('supports bookmarks, attachment search, format copy, replace, paste-as-file and model override', () => {
    const bookmarks = toggleBookmark([], { messageId: 'm1', conversationId: 'c1', label: 'key', at: 1 });
    expect(bookmarks).toHaveLength(1);
    expect(toggleBookmark(bookmarks, { messageId: 'm1', conversationId: 'c1', label: 'key', at: 2 })).toEqual([]);
    expect(searchAttachments([{ id: '1', name: 'Report.pdf', text: 'Revenue' }, { id: '2', name: 'photo.png' }], 'revenue')).toHaveLength(1);
    expect(copyInFormat('# Title\n**bold** [link](https://x)', 'plain')).toBe('Title\nbold link');
    expect(copyInFormat('# Title\n**bold**', 'html')).toContain('<h1>Title</h1>');
    expect(findAndReplace('one one', 'one', 'two', { all: false })).toEqual({ text: 'two one', count: 1 });
    expect(findAndReplace('One one', 'one', 'two')).toEqual({ text: 'two two', count: 2 });
    expect(pasteAsFile({ text: '  ', now: 1 })).toBeNull();
    expect(pasteAsFile({ text: 'Quarterly plan\nmore', now: 10 })).toMatchObject({ name: expect.stringMatching(/^Quarterly plan-.*\.txt$/), mimeType: 'text/plain' });
    expect(setMessageOverride({ m1: 'a' }, 'm1', 'b')).toEqual({ m1: 'b' });
    expect(setMessageOverride({ m1: 'a' }, 'm1')).toEqual({});
  });
});

describe('refinement 10: Windows Quick Ask', () => {
  it('validates window size, shortcut defaults, input and Esc/open behavior', () => {
    expect(normalizeQuickAskSettings({ width: 10, height: 9999 })).toMatchObject({ width: 320, height: 720, enabled: false, shortcut: 'CommandOrControl+Shift+Space' });
    expect(normalizeQuickAskSettings({ width: 500, height: 300, enabled: true, shortcut: ' ' }).shortcut).toBe('CommandOrControl+Shift+Space');
    expect(quickAskSubmission({ text: '', files: [] }).valid).toBe(false);
    expect(quickAskSubmission({ text: 'hi', files: [{ name: 'a', size: 1, uri: 'file:///a' }], imageUri: 'file:///i' })).toMatchObject({ valid: true, files: 1, hasImage: true });
    expect(quickAskOnEscape()).toEqual({ action: 'dismiss', keepDraft: true });
    expect(quickAskOpenInWorkspace(' result ', 'c1')).toEqual({ route: 'Chat', text: 'result', conversationId: 'c1' });
  });
});

describe('refinement 11: desktop conveniences', () => {
  it('handles middle-click, divider reset, show in folder, progress, tray and safe restore', () => {
    expect(isMiddleClickClose({ button: 1 })).toBe(true);
    expect(isMiddleClickClose({ button: 1, ctrlKey: true })).toBe(false);
    expect(dividerWidthAfterDoubleClick(40)).toBe(120);
    expect(showInFolderCommand('C:\\work\\out\\')).toEqual({ action: 'showItemInFolder', path: 'C:/work/out' });
    expect(taskbarProgress(2, 4)).toEqual({ value: 0.5, state: 'normal' });
    expect(taskbarProgress(4, 4)).toEqual({ value: 1, state: 'none' });
    expect(trayBehavior('running')).toEqual({ keepInTray: true, showMenu: true });
    expect(trayBehavior('off')).toEqual({ keepInTray: false, showMenu: false });
    expect(restoreDesktopSession({ tabs: [{ kind: 'chat', id: 'a' }, { kind: 'chat', id: 'b', isPrivate: true }, { kind: 'chat', id: 'c', pinVerifier: 'h' }], panels: [{ id: 'p1' }, { id: 'p2', locked: true }] }))
      .toEqual({ tabs: [{ kind: 'chat', id: 'a' }], panels: [{ id: 'p1' }] });
  });
});

describe('refinement 12: reusable workflows', () => {
  it('converts a finished run to an editable skill, strips secrets and private paths and rechecks permissions', () => {
    const draft = convertRunToSkill({
      workflowId: 'repair', title: 'Fix boiler', status: 'done',
      input: { text: 'Boiler leaks at 5 bar', fields: { site: 'Home' } },
      answers: ['Yes'], outputs: ['Use token=abc123 and open /home/alice/boiler.pdf'],
    });
    expect(draft.inputs).toEqual(['input', 'site']);
    expect(draft.instructions).toContain('{{input}}');
    expect(draft.instructions).not.toContain('token=abc123');
    expect(draft.instructions).not.toContain('/home/alice');
    expect(draft.redactions).toBeGreaterThan(0);
    expect(() => convertRunToSkill({ workflowId: 'x', status: 'running' })).toThrow(/finished run/);
    expect(recheckSkillPermissions(['read_input', 'write_file'], ['read_input'])).toEqual({ ok: false, missing: ['write_file'] });
    expect(stripSecretsAndPrivatePaths('ghp_abcdefghijklmnop').redactions).toBe(1);
  });
});

describe('refinement 13: connector maintenance', () => {
  it('warns on expiry, finds duplicates, limits use, exports without secrets and suggests missing connectors', () => {
    const now = Date.UTC(2026, 0, 1);
    expect(credentialWarnings([{ serverId: 's', expiresAt: now + 3 * 86_400_000 }], now)[0].message).toMatch(/3 days/);
    expect(credentialWarnings([{ serverId: 's', expiresAt: now + 30 * 86_400_000 }], now)).toEqual([]);
    expect(duplicateActions([{ id: '1', name: 'List', method: 'GET', path: '/items' }, { id: '2', name: 'list', method: 'get', path: '/items' }]))
      .toEqual([{ kept: '1', duplicates: ['2'], reason: 'Same method, path and name.' }]);
    expect(usageLimitStatus({ used: 30, limit: 30, window: 'minute', resetAt: now + 5000 }, now)).toMatchObject({ allowed: false, remaining: 0, retryAfterSec: 5 });
    const exported = exportConnectorConfig([{ id: 'c', name: 'API', baseUrl: 'https://x.test', secretRef: { ref: 'tok', name: 'Authorization' }, actions: [{ id: 'a', name: 'Get', method: 'GET', path: '/a' }] }]);
    expect(exported).toContain('"secretRef": "tok"');
    expect(exported).not.toMatch(/Authorization|Bearer|secretValue/);
    expect(suggestMissingConnector('Open the GitHub repository and check the pull request', [])).toBe('GitHub');
    expect(suggestMissingConnector('Open GitHub repository', ['GitHub'])).toBeNull();
  });
});

describe('refinement 14: author controls', () => {
  it('shows counts, characters, timeline, threads, phrases, print preview and separate critic report', () => {
    const chapters = [
      { title: 'One', text: 'Mara met Ivo in Paris on Monday. Ivo said never again.' },
      { title: 'Two', text: 'Mara returned to Paris and found the key.' },
    ];
    const summary = authorControlSummary({
      chapters,
      bible: { characters: ['Mara', 'Ivo'], timeline: ['Paris', 'Monday'], threads: ['Open: who has the key?', 'Closed: the letter'] },
      phrasePreferences: { name: 'mine', banned: ['delve'] },
    });
    expect(summary.wordCounts).toEqual([{ title: 'One', words: 11 }, { title: 'Two', words: 8 }]);
    expect(summary.totalWords).toBe(19);
    expect(summary.characters).toEqual([{ character: 'Mara', mentions: 2, firstChapter: 'One' }, { character: 'Ivo', mentions: 2, firstChapter: 'One' }]);
    expect(summary.timeline[0].entries).toEqual(['Paris', 'Monday']);
    expect(summary.openThreads).toEqual(['Open: who has the key?']);
    expect(chapterWordCounts(chapters)).toHaveLength(2);
    expect(printPreview({ chapters, wordsPerPage: 10 })).toEqual({ pages: 2, chapterStarts: [{ title: 'One', page: 1 }, { title: 'Two', page: 2 }] });
    expect(continuityOnlyFindings([{ severity: 'major', problem: 'Mara forgot the key' }, { severity: 'minor', problem: 'Overused word' }])).toHaveLength(1);
    expect(criticReport([{ severity: 'blocking', problem: 'Plot hole' }])).toMatch(/separate from continuity/);
  });
});

describe('refinement 15: theme and Shelly polish', () => {
  it('resets one property, toggles decoration, picks density/mascot, opens activity and respects reduced motion', () => {
    const appearance: any = { palette: 'ocean', accent: 'amber', density: 'compact', effects: true, mascotVisible: false };
    expect(resetAppearanceProperty(appearance, 'palette', { palette: 'atlantis' })).toMatchObject({ palette: 'atlantis', accent: 'amber' });
    expect(resetAppearanceProperty(appearance, 'accent')).not.toHaveProperty('accent');
    expect(decorationEnabled({ ...appearance, decorationEnabled: false })).toBe(false);
    expect(decorationEnabled({ ...appearance, effects: false })).toBe(false);
    expect(mascotModeFor({ ...appearance })).toBe('minimal');
    expect(mascotModeFor({ ...appearance, mascotMode: 'hidden' })).toBe('hidden');
    expect(mascotModeFor({ ...appearance, mascotVisible: true, characterArtMode: 'full' })).toBe('full');
    expect(compactDensity(appearance)).toBe(true);
    expect(shellyActivityClick({ label: '', status: 'running', conversationId: 'c1' })).toEqual({ label: 'Working now', route: 'Chat', conversationId: 'c1' });
    expect(shellyActivityClick({ status: 'idle' })).toEqual({ label: 'Nothing running now', route: null });
    expect(motionDurationFor('reduced', false, 300)).toBe(0);
    expect(motionDurationFor('system', true, 300)).toBe(0);
    expect(motionDurationFor('full', true, 300)).toBe(300);
  });
});
