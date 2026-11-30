// In the Windows app, AirLLM (started from Models > Big models with AirLLM) answers on this PC only, like any OpenAI-style server. When it is ready the app
// lists it under Models as a remote server, so a model too big for memory is chosen and used like every other one; when AirLLM stops the entry goes away.
import { remoteServerManager } from '../../src/services/remoteServerManager';

interface AirllmHost {
  status: () => Promise<{ running: boolean; endpoint: string | null }>;
  onState: (cb: (s: { phase: string; endpoint?: string }) => void) => () => void;
}
const NAME = 'AirLLM (big model, slow)';

async function add(endpoint: string): Promise<void> {
  try { await remoteServerManager.addServer({ name: NAME, endpoint, providerType: 'openai-compatible', notes: 'Runs on this PC through AirLLM. It loads one layer at a time, so each word can take seconds to minutes.' }); } catch (e) { console.warn('[airllm] could not add the server', e); }
}

async function remove(): Promise<void> {
  for (const s of remoteServerManager.getServers().filter((x) => x.name === NAME)) await remoteServerManager.removeServer(s.id).catch(() => undefined);
}

export function watchAirllm(): void {
  const host = (globalThis as { atlasHost?: { airllm?: AirllmHost } }).atlasHost?.airllm;
  if (!host) return;
  host.onState((s) => { if (s.phase === 'ready' && s.endpoint) void add(s.endpoint); else if (s.phase === 'stopped') void remove(); });
  void host.status().then((s) => { if (s.running && s.endpoint) void add(s.endpoint); else void remove(); }).catch(() => undefined);
}
