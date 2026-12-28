import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { listToolContracts, resolveToolContract, validateToolInput } from '../../../src/services/tools/toolContracts';
import { toolManifest } from '../../../src/platform/toolAvailability';

describe('executable tool contracts', () => {
  it('covers every advertised built-in tool with stable identity, inputs and executor path', () => {
    expect(AVAILABLE_TOOLS.length).toBeGreaterThan(50);
    for (const target of ['android', 'windows', 'web'] as const) {
      const contracts = listToolContracts(target, {});
      expect(contracts.length).toBe(AVAILABLE_TOOLS.length);
      expect(new Set(contracts.map((c) => c.id)).size).toBe(contracts.length);
      for (const contract of contracts) {
        expect(contract.name).toBeTruthy();
        expect(contract.displayName).toBeTruthy();
        expect(contract.executor).toEqual({ kind: 'built-in', entry: 'executeToolCall', handler: 'dispatchTool' });
        expect(contract.outputValidator).toMatch(/readback|status/i);
        expect(contract.recoveryPath).toBeTruthy();
        expect(contract.platformSupport[target]).toMatch(/supported|limited|unsupported/);
        expect(contract.status).toMatch(/^(Ready|Setup required|Permission required|Offline unavailable|Limited|Unsupported|Failed)$/);
        if (contract.status !== 'Ready') expect(contract.remedy.length).toBeGreaterThan(0);
        expect(contract.manifestDeclared).toBe(true);
        expect(Array.isArray(contract.inputs)).toBe(true);
      }
    }
  });

  it('shows setup, permission, offline and unsupported states with one exact remedy', () => {
    const keyed = listToolContracts('android', {}).find((c) => c.apiKeys.length > 0);
    if (keyed) {
      expect(keyed.status).toBe('Setup required');
      expect(keyed.remedy).not.toMatch(/^This build cannot run/);
      const ready = resolveToolContract(keyed.id, 'android', { apiKeys: Object.fromEntries(keyed.apiKeys.map((key) => [key, true])) as never });
      expect(ready?.status).toBe('Ready');
    }
    const networkTool = listToolContracts('android', { network: false }).find((c) => c.network);
    expect(networkTool?.status).toBe('Offline unavailable');
    expect(networkTool?.remedy).toMatch(/internet|network|offline/i);
    const permissionTool = (['android', 'windows', 'web'] as const).flatMap((target) => listToolContracts(target, { permissions: { 'screen-control': false } })).find((c) => c.status === 'Permission required');
    expect(permissionTool).toBeTruthy();
    expect(permissionTool?.permissions).toContain('screen-control');
    const windowsOnly = listToolContracts('android', {}).find((c) => c.platformSupport.android === 'unsupported' && c.platformSupport.windows === 'supported');
    expect(windowsOnly).toBeTruthy();
    expect(windowsOnly?.status).toBe('Unsupported');
    expect(windowsOnly?.platformSupport.windows).toBe('supported');
    expect(resolveToolContract('does-not-exist', 'android')).toBeNull();
    const modelTool = (['android', 'windows', 'web'] as const).flatMap((target) => listToolContracts(target, { model: false })).find((c) => c.model && c.status === 'Setup required');
    expect(modelTool).toBeTruthy();
    expect(modelTool?.remedy).toMatch(/model/i);
  });

  it('validates required inputs before a tool runs', () => {
    const contract = listToolContracts('android', {}).find((c) => c.inputs.some((i) => i.required));
    expect(contract).toBeTruthy();
    const required = contract!.inputs.find((i) => i.required)!;
    expect(validateToolInput(contract!, {})).toBe(`${required.name} is required.`);
    expect(validateToolInput(contract!, { [required.name]: 'value' })).toBeNull();
    expect(validateToolInput(contract!, null as unknown as Record<string, unknown>)).toMatch(/object/);
  });

  it('uses the manifest as the single source for platform support and declared state', () => {
    for (const tool of AVAILABLE_TOOLS) {
      const manifest = toolManifest(tool.id);
      expect(manifest).toBeTruthy();
      const contract = resolveToolContract(tool.id, 'android', { network: undefined })!;
      expect(contract.manifestDeclared).toBe(!!manifest);
    }
  });
});
