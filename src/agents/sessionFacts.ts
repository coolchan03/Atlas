/**
 * What is actually running this session (audit AG12). Built-in agents must not claim they always run on the phone:
 * answers can come from a local model, from a connected Windows computer, or from a remote model the person chose.
 * This module reads the real device and backend and gives a short, true note for the system prompt.
 */
import { currentTarget } from '../platform/featureSupport';

export interface SessionFacts {
  platform: 'windows' | 'web' | 'android' | 'unknown';
  backend: 'local' | 'remote' | 'none';
  localModel: string;
  remoteModel: string;
  remoteServer: string;
  privacy: 'private-local' | 'remote-server' | 'none';
}

const PLATFORM_LABEL: Record<SessionFacts['platform'], string> = {
  windows: 'the Windows desktop app',
  web: 'a web browser',
  android: 'an Android phone or tablet',
  unknown: 'an unknown device',
};

function readPlatform(): SessionFacts['platform'] {
  try {
    const target = currentTarget();
    return target === 'windows' || target === 'web' || target === 'android' ? target : 'unknown';
  } catch { return 'unknown'; }
}

function readLocalModel(): string {
  try {
    const app = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState();
    const id = app.loadedTextModelId || app.activeModelId;
    if (!id) return '';
    const model = app.downloadedModels.find((m: { id: string; name?: string }) => m.id === id);
    return model?.name || id;
  } catch { return ''; }
}

function readRemote(): { model: string; server: string } {
  try {
    const remote = (require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore')).useRemoteServerStore.getState();
    if (!remote.activeRemoteTextModelId) return { model: '', server: '' };
    const server = remote.servers.find((s: { id: string }) => s.id === remote.activeServerId);
    const models = remote.activeServerId ? (remote.discoveredModels[remote.activeServerId] ?? []) : [];
    const model = models.find((m: { id: string }) => m.id === remote.activeRemoteTextModelId);
    return {
      model: model?.name || remote.activeRemoteTextModelId,
      server: server?.name || 'a remote server',
    };
  } catch { return { model: '', server: '' }; }
}

/** The real platform and model backend right now. Safe when stores are missing (tests, early start). */
export function readSessionFacts(): SessionFacts {
  const platform = readPlatform();
  const remote = readRemote();
  const localModel = readLocalModel();
  if (remote.model) {
    return { platform, backend: 'remote', localModel, remoteModel: remote.model, remoteServer: remote.server, privacy: 'remote-server' };
  }
  if (localModel) {
    return { platform, backend: 'local', localModel, remoteModel: '', remoteServer: '', privacy: 'private-local' };
  }
  return { platform, backend: 'none', localModel: '', remoteModel: '', remoteServer: '', privacy: 'none' };
}

/** Short plain-English facts the model can repeat truthfully when asked where it runs. */
export function sessionFactsNote(facts: SessionFacts = readSessionFacts()): string {
  const device = `This session runs in ${PLATFORM_LABEL[facts.platform]}.`;
  let backend: string;
  if (facts.backend === 'remote') {
    backend = `Answers come from the remote model "${facts.remoteModel}" on ${facts.remoteServer}: the prompt and the conversation are sent to that server.`;
  } else if (facts.backend === 'local') {
    backend = `Answers come from the local model "${facts.localModel}" on this device; the conversation stays on this device.`;
  } else {
    backend = 'No model is loaded yet, so no answer has been produced.';
  }
  return `\n\nSESSION FACTS (true right now; never claim otherwise): ${device} ${backend} Do not say you run entirely on the phone unless both the device is Android and the model is local.`;
}

/** Replace shipped prompt wording that promised all work stays on the phone. Custom text is left alone. */
export function neutralizePhoneClaims(prompt: string): string {
  return prompt
    .replace(/running entirely on the user's phone/gi, 'running for the user on their device or a connected service')
    .replace(/running privately on the user's (own )?phone/gi, 'running for the user with their chosen privacy setting')
    .replace(/running privately on the user's own device/gi, 'running for the user with their chosen privacy setting')
    .replace(/running on the user's own phone/gi, 'running for the user')
    .replace(/running (a [^.]*? )?on the user's (own )?phone/gi, 'running for the user')
    .replace(/You work on the person's device, privately\./g, 'You work on the person\'s project with the privacy setting of the chosen model.');
}
