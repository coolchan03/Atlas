/** Audit A12: persisted consented program checks and the trusted host probe. */
import { defaultSkillRuntime } from '../../../src/skills/skillCapabilities';
import {
  canCheckProgramsOnHost, hostPlatform, probeProgramWithHost, useProgramChecks, verifiedProgramNames,
} from '../../../src/skills/programChecks';
import '../../../src/services/tools/registry';

const bridge = (value: unknown) => {
  (globalThis as { atlasHost?: unknown }).atlasHost = value;
};

afterEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  useProgramChecks.setState({ programs: {} });
});

describe('program check store', () => {
  it('stores present and missing results, ignores errors and lists only verified programs', () => {
    bridge({ platform: 'win32' });
    useProgramChecks.getState().record([
      { name: 'Node', status: 'present', detail: 'Found node at C:\\node.exe.' },
      { name: 'curl', status: 'missing', detail: 'Windows did not find curl.' },
      { name: 'git', status: 'error', detail: 'Lookup failed.' },
    ]);
    const programs = useProgramChecks.getState().programs;
    expect(programs.node).toMatchObject({ present: true, detail: 'Found node at C:\\node.exe.' });
    expect(programs.curl).toMatchObject({ present: false, detail: 'Windows did not find curl.' });
    expect(programs.git).toBeUndefined();
    expect(verifiedProgramNames()).toEqual(['node']);
    expect(defaultSkillRuntime().availablePrograms).toContain('node');
    useProgramChecks.getState().clear();
    expect(verifiedProgramNames()).toEqual([]);
  });

  it('does not let a later failed lookup pretend an old present program is still ready', () => {
    useProgramChecks.getState().record([{ name: 'node', status: 'present', detail: 'Found.' }]);
    useProgramChecks.getState().record([{ name: 'node', status: 'missing', detail: 'Gone.' }]);
    expect(verifiedProgramNames()).toEqual([]);
  });
});

describe('host program probe', () => {
  it('reports the host platform and only allows checks on Windows', () => {
    bridge({ platform: 'win32' });
    expect(hostPlatform()).toBe('win32');
    expect(canCheckProgramsOnHost()).toBe(true);
    bridge({ platform: 'windows' });
    expect(canCheckProgramsOnHost()).toBe(true);
    bridge({ platform: 'android' });
    expect(canCheckProgramsOnHost()).toBe(false);
    bridge(undefined);
    expect(canCheckProgramsOnHost()).toBe(false);
  });

  it('calls the trusted host with one program name and fails closed when unsupported', async () => {
    const ext = jest.fn(async (_name: string, _req: Record<string, unknown>) => ({ name: 'node', supported: true, available: true, detail: 'Found node.' }));
    bridge({ platform: 'win32', ext });
    await expect(probeProgramWithHost('node')).resolves.toEqual({ available: true, detail: 'Found node.' });
    expect(ext).toHaveBeenCalledWith('program:check', { name: 'node' });
    ext.mockResolvedValueOnce({ name: 'node', supported: false, available: false, detail: 'Program checks run only in the Windows app.' });
    await expect(probeProgramWithHost('node')).rejects.toThrow(/Windows app/);
  });

  it('refuses to guess when no desktop host exists', async () => {
    bridge(undefined);
    await expect(probeProgramWithHost('node')).rejects.toThrow(/only in the Windows app/);
    bridge({ platform: 'win32' });
    await expect(probeProgramWithHost('node')).rejects.toThrow(/only in the Windows app/);
  });
});
