/**
 * Atomic and reversible edits (audit H16): a version conflict saves nothing, a failed save restores the old text,
 * a backup is kept, and rollback puts the backup back. Also covers the settings presets and the palette scopes.
 */
import { atomicEditFile, contentVersion, memoryFileIo, readWithVersion, rollbackFile } from '../../../src/design/atomicEdit';
import { presetById, presetFor, presetValuesOf, SETTINGS_PRESETS } from '../../../src/settings/presets';
import {
  KIND_LABELS, PALETTE_SCOPES, filterByScope, itemEntries, parseSettingPaletteId, rankPaletteItems, settingPaletteId,
} from '../../../src/navigation/commandPalette';

describe('atomicEditFile', () => {
  it('reads a version, saves through a temporary file and keeps a backup', async () => {
    const io = memoryFileIo({ 'notes.md': 'old' });
    const read = await readWithVersion(io, 'notes.md');
    expect(read).toMatchObject({ text: 'old', exists: true, version: contentVersion('old') });
    const result = await atomicEditFile(io, 'notes.md', { next: 'new', expectedVersion: read.version });
    expect(result).toMatchObject({ ok: true, path: 'notes.md', version: contentVersion('new'), backupPath: 'notes.md.bak' });
    expect(io.snapshot()).toEqual({ 'notes.md': 'new', 'notes.md.bak': 'old' });
  });

  it('refuses to save when the file changed after it was read', async () => {
    const io = memoryFileIo({ 'notes.md': 'old' });
    const read = await readWithVersion(io, 'notes.md');
    await io.write('notes.md', 'someone else wrote this');
    const result = await atomicEditFile(io, 'notes.md', { next: 'mine', expectedVersion: read.version });
    expect(result.ok).toBe(false);
    expect(result.conflict).toBe(true);
    expect(io.snapshot()['notes.md']).toBe('someone else wrote this');
  });

  it('restores the old text when the final write fails without rename', async () => {
    const io = memoryFileIo({ 'notes.md': 'old' }, { noRename: true, fail: (path) => path === 'notes.md' });
    const result = await atomicEditFile(io, 'notes.md', { next: 'new' });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('old text was restored');
    expect(io.snapshot()['notes.md']).toBe('old');
    expect(io.snapshot()['notes.md.tmp']).toBeUndefined();
  });

  it('restores the old text when the swap fails', async () => {
    const io = memoryFileIo({ 'notes.md': 'old' }, { fail: (path) => path === 'notes.md' });
    const result = await atomicEditFile(io, 'notes.md', { next: 'new' });
    expect(result.ok).toBe(false);
    expect(io.snapshot()['notes.md']).toBe('old');
  });

  it('does not touch the file when the backup cannot be written', async () => {
    const io = memoryFileIo({ 'notes.md': 'old' }, { fail: (path) => path.endsWith('.bak') });
    const result = await atomicEditFile(io, 'notes.md', { next: 'new' });
    expect(result.ok).toBe(false);
    expect(io.snapshot()['notes.md']).toBe('old');
  });

  it('creates a new file and rolls back from its backup', async () => {
    const io = memoryFileIo({});
    const created = await atomicEditFile(io, 'new.md', { next: 'first' });
    expect(created).toMatchObject({ ok: true, backupPath: undefined });
    expect(io.snapshot()['new.md']).toBe('first');
    await atomicEditFile(io, 'new.md', { next: 'second' });
    expect(await rollbackFile(io, 'new.md', 'new.md.bak')).toBe(true);
    expect(io.snapshot()['new.md']).toBe('first');
    expect(await rollbackFile(io, 'new.md', 'missing.bak')).toBe(false);
  });
});

describe('interface presets (W01-04)', () => {
  it('has simple, standard and advanced with distinct interface patches and no safety switches', () => {
    expect(SETTINGS_PRESETS.map((p) => p.id)).toEqual(['simple', 'standard', 'advanced']);
    for (const preset of SETTINGS_PRESETS) expect(preset.patch).not.toHaveProperty('safeMode');
    expect(presetById('simple').patch.thinkingEnabled).toBe(false);
    expect(presetById('simple').patch.trimTools).toBe(false);
    expect(presetById('standard').patch.trimTools).toBe(true);
    expect(presetById('advanced').patch.thinkingEnabled).toBe(true);
  });
  it('detects the active preset and treats mixed values as custom', () => {
    expect(presetFor(presetValuesOf({}))).toBe('standard');
    expect(presetFor(presetById('simple').patch)).toBe('simple');
    expect(presetFor(presetById('advanced').patch)).toBe('advanced');
    expect(presetFor({ ...presetById('standard').patch, thinkingEnabled: true })).toBe('custom');
  });
  it('ignores safe mode when matching and filling preset values', () => {
    const values = presetValuesOf({ safeMode: true } as any);
    expect(values).not.toHaveProperty('safeMode');
    expect(presetFor({ ...presetById('simple').patch, safeMode: true } as any)).toBe('simple');
  });
});

describe('command palette scopes and sources (H06)', () => {
  const settings = { label: 'Context length', route: 'AgentEdit', params: { agentId: 'a1' } };
  it('offers scopes for every kind', () => {
    expect(KIND_LABELS.agent).toBe('Agent');
    expect(KIND_LABELS.setting).toBe('Setting');
    expect(PALETTE_SCOPES.map((s) => s.id)).toEqual(['all', 'screen', 'action', 'chat', 'project', 'artifact', 'agent', 'skill', 'tool', 'model', 'setting']);
  });
  it('adds agents, skills, tools, models and settings to palette entries', () => {
    const items = itemEntries({
      chats: [{ id: 'c1', title: 'Tax chat', updatedAt: '2026-01-01' }],
      projects: [{ id: 'p1', name: 'Books' }],
      artifacts: [{ id: 'f1', title: 'Report' }],
      agents: [{ id: 'accountant', name: 'Accountant' }, { id: 'secret', name: 'Hidden', hidden: true }],
      skills: [{ name: 'tax-prep' }],
      tools: [{ id: 'web_search', displayName: 'Web search' }],
      models: [{ id: 'm1', name: 'Tiny model' }],
      settings: [settings],
    });
    const kinds = items.map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(['chat', 'project', 'artifact', 'agent', 'skill', 'tool', 'model', 'setting']));
    expect(items.some((i) => i.label === 'Hidden')).toBe(false);
    expect(rankPaletteItems(filterByScope(items, 'tool'), 'search')[0]).toMatchObject({ kind: 'tool', id: 'tool:web_search' });
    expect(filterByScope(items, 'agent')).toHaveLength(1);
    expect(filterByScope(items, 'all')).toHaveLength(items.length);
  });
  it('encodes and decodes settings with params', () => {
    const id = settingPaletteId(settings.route, settings.params);
    expect(parseSettingPaletteId(id.replace(/^setting:/, ''))).toEqual({ route: 'AgentEdit', params: { agentId: 'a1' } });
    expect(parseSettingPaletteId('Skills')).toEqual({ route: 'Skills' });
    expect(parseSettingPaletteId('')).toBeNull();
    expect(parseSettingPaletteId('%7Bbad')).toBeNull();
  });
});
