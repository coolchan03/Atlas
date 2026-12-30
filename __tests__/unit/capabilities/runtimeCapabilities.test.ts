/** Runtime capability states (final candidate audit L29): plain statuses from real local facts. */
import {
  RUNTIME_STATUS_LABEL,
  buildRuntimeCapabilities,
  type RuntimeCapabilityId,
} from '../../../src/capabilities/runtimeCapabilities';

const byId = (facts: Parameters<typeof buildRuntimeCapabilities>[0], id: RuntimeCapabilityId) =>
  buildRuntimeCapabilities(facts).find((capability) => capability.id === id)!;

describe('runtime capabilities', () => {
  it('uses plain status labels that cover every state', () => {
    expect(RUNTIME_STATUS_LABEL).toEqual({
      available: 'Available',
      'setup-needed': 'Setup Needed',
      unsupported: 'Unsupported',
      'temporarily-unavailable': 'Temporarily Unavailable',
      'requires-approval': 'Requires Approval',
    });
  });

  it('shows setup needed, unsupported and temporary states on the web build', () => {
    const facts = { target: 'web' as const, localModelLoaded: true, remoteModelReady: false, ocrAvailable: false };
    expect(byId(facts, 'chat')).toMatchObject({ status: 'available' });
    expect(byId(facts, 'local-model')).toMatchObject({ status: 'available' });
    expect(byId(facts, 'remote-model')).toMatchObject({ status: 'setup-needed' });
    expect(byId(facts, 'browser')).toMatchObject({ status: 'unsupported' });
    expect(byId(facts, 'android-apps')).toBeUndefined(); // only the Android app talks about Android apps
    expect(byId(facts, 'windows-computer')).toMatchObject({ status: 'unsupported' });
    expect(byId(facts, 'mcp')).toMatchObject({ status: 'setup-needed' });
    expect(byId(facts, 'scheduling')).toMatchObject({ status: 'temporarily-unavailable' });
    expect(byId(facts, 'receipt-ocr')).toMatchObject({ status: 'setup-needed' });
    expect(byId(facts, 'work-recovery')).toMatchObject({ status: 'available' });
    expect(byId({ ...facts, localModelLoaded: false, remoteModelReady: true }, 'chat')).toMatchObject({ status: 'available' });
    expect(byId({ ...facts, localModelLoaded: false, remoteModelReady: true }, 'remote-model')).toMatchObject({ status: 'available' });
    expect(byId({ ...facts, localModelLoaded: false, remoteModelReady: true }, 'chat').detail).toMatch(/model is ready/);
  });

  it('does not mark chat ready without a model', () => {
    const facts = { target: 'android' as const, localModelLoaded: false, remoteModelReady: false };
    expect(byId(facts, 'chat')).toMatchObject({ status: 'setup-needed' });
    expect(byId(facts, 'chat').detail).toMatch(/load a local model.*remote server/i);
  });

  it('marks Windows screen and browser tools available only when the host is present', () => {
    const facts = {
      target: 'windows' as const,
      localModelLoaded: false,
      remoteModelReady: true,
      browserHost: true,
      desktopHost: true,
      mcpTotal: 2,
      mcpConnected: 1,
      ocrAvailable: true,
    };
    expect(byId(facts, 'browser')).toMatchObject({ status: 'available' });
    expect(byId(facts, 'windows-computer')).toMatchObject({ status: 'available' });
    expect(byId(facts, 'mcp')).toMatchObject({ status: 'requires-approval' });
    expect(byId(facts, 'mcp').detail).toMatch(/1 of 2 enabled servers connected/);
    expect(byId(facts, 'receipt-ocr')).toMatchObject({ status: 'available' });
    expect(byId(facts, 'scheduling')).toMatchObject({ status: 'available' });

    const missingHost = { ...facts, browserHost: false, desktopHost: false, mcpTotal: 1, mcpConnected: 0 };
    expect(byId(missingHost, 'browser')).toMatchObject({ status: 'temporarily-unavailable' });
    expect(byId(missingHost, 'windows-computer')).toMatchObject({ status: 'temporarily-unavailable' });
    expect(byId(missingHost, 'mcp')).toMatchObject({ status: 'temporarily-unavailable' });
  });

  it('says on Android that it cannot control other installed apps, and leaves the row out elsewhere', () => {
    expect(byId({ target: 'android', localModelLoaded: true, remoteModelReady: false }, 'android-apps').status).toBe('unsupported');
    expect(byId({ target: 'android', localModelLoaded: true, remoteModelReady: false }, 'android-apps').detail).toMatch(/cannot control other installed apps/i);
    expect(byId({ target: 'windows', localModelLoaded: true, remoteModelReady: false }, 'android-apps')).toBeUndefined();
  });
});
