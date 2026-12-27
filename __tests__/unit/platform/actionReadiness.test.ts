/** Audit A01/A02: recursive action dependencies, fail-closed manifests and navigation readiness. */
import {
  DEPENDENCY_NODES, declaredActionIds, resolveAction, type DependencyContext,
} from '../../../src/platform/dependencyGraph';
import { navigationReadiness, probeActionReadiness } from '../../../src/platform/actionReadiness';
import { actionRequirementFor, SCREEN_ACTIONS } from '../../../src/platform/actionManifest';
import { screenRequirement } from '../../../src/platform/screenManifest';
import { readBinaryFacts, readRuntimeFacts } from '../../../src/platform/runtimeTruth';
import { liveToolRuntimeState } from '../../../src/platform/toolRuntimeState';

const android: DependencyContext = { target: 'android' };
const windows: DependencyContext = { target: 'windows' };
const web: DependencyContext = { target: 'web' };

describe('recursive action dependencies (A01)', () => {
  it('requires the model and storage before starting or resuming an Android agent job', () => {
    const missing = resolveAction('AndroidAgentMode', 'resume-job', android);
    expect(missing.declared).toBe(true);
    expect(missing.allowed).toBe(true);
    expect(missing.ready).toBe(false);
    expect(missing.status).toBe('needs-setup');
    expect(missing.reason).toMatch(/Text model/);
    expect(missing.setup).toMatch(/Models/);
    const ready = resolveAction('AndroidAgentMode', 'resume-job', {
      ...android, models: { text: true }, storage: { local: true },
    });
    expect(ready.ready).toBe(true);
    expect(ready.status).toBe('ready');
  });

  it('requires the downloaded engine for Python and TypeScript but not JavaScript', () => {
    expect(resolveAction('CodeSandbox', 'run-javascript', android).ready).toBe(true);
    const python = resolveAction('CodeSandbox', 'run-python', android);
    expect(python.status).toBe('needs-setup');
    expect(python.reason).toMatch(/Python runtime/);
    expect(python.dependencies.some((dep) => dep.id === 'binary:python')).toBe(true);
    expect(resolveAction('CodeSandbox', 'run-python', { ...android, binaries: { python: true } }).ready).toBe(true);
    expect(resolveAction('CodeSandbox', 'run-typescript', { ...android, binaries: { typescript: true } }).ready).toBe(true);
  });

  it('checks API keys, hosts, permissions, binaries and storage recursively', () => {
    expect(resolveAction('GitHub', 'connect', android).reason).toMatch(/GitHub token/);
    expect(resolveAction('GitHub', 'connect', { ...android, apiKeys: { github: true }, storage: { local: true } }).ready).toBe(true);
    expect(resolveAction('SshHosts', 'test-host', web).status).toBe('blocked');
    const noHost = resolveAction('SshHosts', 'test-host', windows);
    expect(noHost.status).toBe('needs-setup');
    expect(noHost.reason).toMatch(/shell|bridge/i);
    expect(resolveAction('SshHosts', 'test-host', { ...windows, hosts: { 'desktop-shell': true } }).ready).toBe(true);
    const noExt = resolveAction('McpServers', 'add-local-command', windows);
    expect(noExt.status).toBe('needs-setup');
    expect(resolveAction('McpServers', 'add-local-command', {
      ...windows, hosts: { 'desktop-ext': true }, storage: { local: true },
    }).ready).toBe(true);
    expect(resolveAction('McpServers', 'connect-server', { ...android, storage: { local: true } }).ready).toBe(true);
    const storage = resolveAction('McpServers', 'connect-server', { ...android, storage: { local: false } });
    expect(storage.status).toBe('needs-setup');
    expect(storage.setup).toMatch(/storage/i);
  });

  it('splits in-app widget design from Android home-screen widgets in action checks', () => {
    expect(resolveAction('WidgetStudio', 'open', web).ready).toBe(true);
    expect(resolveAction('WidgetStudio', 'save-widget', { ...web, storage: { local: true } }).ready).toBe(true);
    expect(resolveAction('WidgetStudio', 'save-widget', web).status).toBe('needs-setup');
    expect(resolveAction('WidgetStudio', 'publish-home-screen', web).status).toBe('blocked');
    expect(resolveAction('WidgetStudio', 'publish-home-screen', windows).status).toBe('blocked');
    expect(resolveAction('WidgetStudio', 'publish-home-screen', android).ready).toBe(true);
  });

  it('describes Android, Windows and web scopes for Android Agent Mode and Voice lab', () => {
    const agentWeb = resolveAction('AndroidAgentMode', 'open', web);
    expect(agentWeb.allowed).toBe(false);
    expect(agentWeb.status).toBe('blocked');
    expect(navigationReadiness('AndroidAgentMode', 'web').allowed).toBe(false);
    expect(resolveAction('AndroidAgentMode', 'open', android).ready).toBe(true);
    const voiceWeb = resolveAction('VoiceLab', 'open', web);
    expect(voiceWeb.status).toBe('blocked');
    const voiceWindows = resolveAction('VoiceLab', 'open', windows);
    expect(voiceWindows.allowed).toBe(true);
    expect(voiceWindows.status).toBe('needs-setup');
    expect(resolveAction('VoiceLab', 'clone-voice', { ...windows, binaries: { voicebox: true } }).ready).toBe(true);
    expect(resolveAction('VoiceLab', 'clone-voice', windows).reason).toMatch(/Voicebox/);
    expect(resolveAction('VoiceLab', 'run-voice-lab', { ...android, binaries: { 'android-voice-lab': true } }).ready).toBe(true);
  });

  it('probes the host node runtime through paper:status for scheduled paper tests', async () => {
    const host = globalThis as { atlasHost?: unknown };
    const ext = (nodeAvailable: boolean) => jest.fn(async (name: string) => {
      if (name === 'paper:status') return { runtime: { nodePath: '/fake/node.exe', nodeAvailable }, task: { supported: true } };
      if (name === 'screen:control:status') return { enabled: false };
      if (name === 'program:check') throw new Error('program:check must not replace the host node path check');
      return {};
    });
    try {
      host.atlasHost = { ext: ext(false) };
      const blocked = await probeActionReadiness('HypothesisLab', 'start-paper-test', 'windows');
      expect(blocked.ready).toBe(false);
      expect(blocked.reason).toMatch(/Node\.js runtime/);
      host.atlasHost = { ext: ext(true) };
      const ready = await probeActionReadiness('HypothesisLab', 'start-paper-test', 'windows');
      expect(ready.ready).toBe(true);
    } finally {
      delete host.atlasHost;
    }
  });

  it('reports real local and workspace storage facts for tool dispatch', async () => {
    const state = await liveToolRuntimeState('android');
    expect(state.storage).toEqual({ local: true, workspace: true });
  });

  it('falls back to program:check when paper:status fails and reads the Windows screen-control permission', async () => {
    const host = globalThis as { atlasHost?: unknown };
    try {
      host.atlasHost = {
        ext: jest.fn(async (name: string) => {
          if (name === 'paper:status') throw new Error('paper host unavailable');
          if (name === 'program:check') return { available: true };
          if (name === 'screen:control:status') return { enabled: false };
          return {};
        }),
      };
      expect((await readBinaryFacts('windows')).node).toBe(true);
      const facts = await readRuntimeFacts('windows');
      expect(facts['screen-control']?.permissionGranted).toBe(false);
      host.atlasHost = { ext: jest.fn(async (name: string) => (name === 'screen:control:status' ? { enabled: true } : {})) };
      expect((await readRuntimeFacts('windows'))['screen-control']?.permissionGranted).toBe(true);
    } finally {
      delete host.atlasHost;
    }
  });

  it('fails closed for undeclared screens and actions', () => {
    const unknownScreen = resolveAction('NotDeclaredScreen', 'open', android);
    expect(unknownScreen).toMatchObject({ declared: false, allowed: false, ready: false, status: 'blocked' });
    expect(unknownScreen.reason).toMatch(/not declared in the capability manifest/);
    const unknownAction = resolveAction('Chat', 'not-a-real-action', android);
    expect(unknownAction).toMatchObject({ declared: false, allowed: false, ready: false, status: 'blocked' });
    expect(unknownAction.reason).toMatch(/not declared in the action manifest/);
    expect(actionRequirementFor('Chat', 'not-a-real-action')).toBeUndefined();
    expect(declaredActionIds('NotDeclaredScreen')).toEqual([]);
    expect(navigationReadiness('NotDeclaredScreen', 'android').allowed).toBe(false);
  });
});

describe('action manifest coverage (A01/A02)', () => {
  const allDependencyIds = (requirement: { dependencies: string[]; optional?: string[] }): string[] => [
    ...requirement.dependencies,
    ...(requirement.optional ?? []),
  ];

  it('declares every screen action against known dependency nodes and declared screens', () => {
    for (const [screen, actions] of Object.entries(SCREEN_ACTIONS)) {
      expect(screenRequirement(screen)).toBeDefined();
      expect(actions.open).toBeDefined();
      for (const [action, requirement] of Object.entries(actions)) {
        for (const dependency of allDependencyIds(requirement)) {
          expect({ screen, action, dependency, known: !!DEPENDENCY_NODES[dependency] })
            .toEqual({ screen, action, dependency, known: true });
        }
      }
    }
  });

  it('declares the key actions wired into the screens', () => {
    for (const [screen, action] of [
      ['AndroidAgentMode', 'start-job'], ['AndroidAgentMode', 'resume-job'], ['CodeSandbox', 'run-javascript'],
      ['SshHosts', 'test-host'], ['McpServers', 'connect-server'], ['McpServers', 'add-remote-server'],
      ['WidgetStudio', 'open'], ['WidgetStudio', 'save-widget'], ['WidgetStudio', 'publish-home-screen'],
      ['VoiceLab', 'open'], ['VoiceLab', 'run-voice-lab'], ['VoiceLab', 'clone-voice'],
      ['HypothesisLab', 'run-test'],
    ]) {
      expect({ screen, action, declared: !!actionRequirementFor(screen, action) })
        .toEqual({ screen, action, declared: true });
    }
  });

  it('reports a navigation decision for every declared screen on every build', () => {
    for (const screen of Object.keys(SCREEN_ACTIONS)) {
      for (const target of ['android', 'web', 'windows'] as const) {
        const nav = navigationReadiness(screen, target);
        expect(nav.screen).toBe(screen);
        expect(typeof nav.allowed).toBe('boolean');
        expect(nav.reason.length).toBeGreaterThan(0);
      }
    }
  });
});
