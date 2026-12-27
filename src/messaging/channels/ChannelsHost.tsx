import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { useChannels } from './store';
import { loadChannelSecret } from './secrets';
import { buildChannelConfig } from './runtime';
import { runChannelLoop } from './loop';
import { CHANNEL_LABEL } from './core';
import type { ChannelId } from './types';
import { offGridOn } from '../../atlasTools/offGridState';

const CHANNEL_IDS: ChannelId[] = ['discord', 'slack', 'whatsapp', 'signal'];
const ASK_SYSTEM = 'You are Shelly, answering a message the person sent from a chat channel on their phone. Answer in plain text, briefly, with no tables. You cannot use tools from here; if the task needs files, commands or the web, say what to do in the app.';

/** Keeps the channel conversation as an app chat, so answers can be read later in Atlantis. */
function keepInChannelChat(channel: ChannelId, question: string, answer: string): void {
  const { useChatStore, useAppStore } = require('../../stores') as typeof import('../../stores');
  const app = useAppStore.getState();
  const chat = useChatStore.getState();
  const title = CHANNEL_LABEL[channel];
  const known = chat.conversations.find((c: { title: string }) => c.title === title);
  // Quiet: a chat made by an incoming channel message is history, not a chat the person started, so session hooks stay off.
  const id = known?.id ?? chat.createConversation(app.activeModelId ?? app.downloadedModels[0]?.id ?? '', title, undefined, false, undefined, true);
  chat.addMessage(id, { role: 'user', content: question });
  chat.addMessage(id, { role: 'assistant', content: answer });
}

/** Runs the polling loop for one enabled channel while Atlantis is open and active. Draws nothing. */
function ChannelRunner({ channel }: { channel: ChannelId }) {
  const enabled = useChannels((s) => s.entries[channel].enabled);
  const target = useChannels((s) => s.entries[channel].target);
  const account = useChannels((s) => s.entries[channel].account);
  const allowed = useChannels((s) => s.entries[channel].allowed.join(','));
  const secretVersion = useChannels((s) => s.secretVersion);
  useEffect(() => {
    if (!enabled) return undefined;
    const stop = new AbortController();
    let active = AppState.currentState === 'active';
    const watch = AppState.addEventListener('change', (state) => { active = state === 'active'; });
    void (async () => {
      const secret = channel === 'signal' ? null : await loadChannelSecret(channel);
      if (stop.signal.aborted) return;
      const entry = useChannels.getState().entries[channel];
      const config = buildChannelConfig(channel, entry, secret);
      if (!config) { useChannels.getState().setStatus(channel, 'Not ready. Check the channel settings.'); return; }
      await runChannelLoop({
        config, fetcher: (url, init) => fetch(url, init), signal: stop.signal,
        state: () => {
          const st = useChannels.getState();
          const e = st.entries[channel];
          return { enabled: e.enabled, answer: st.answer, cursor: e.cursor, status: e.status };
        },
        setCursor: (cursor) => useChannels.getState().setCursor(channel, cursor),
        setStatus: (status) => useChannels.getState().setStatus(channel, status),
        ask: (text) => require('../../study/engine').askModel(ASK_SYSTEM, text),
        keep: (question: string, answer: string) => keepInChannelChat(channel, question, answer),
        offGrid: offGridOn,
        shouldPause: () => !active,
      });
    })().catch(() => undefined);
    return () => { watch.remove(); stop.abort(); };
  }, [channel, enabled, target, account, allowed, secretVersion]);
  return null;
}

/** Starts every enabled channel bridge. Mounted once above the navigator. */
export function ChannelsHost(): React.ReactElement {
  return <>{CHANNEL_IDS.map((channel) => <ChannelRunner key={channel} channel={channel} />)}</>;
}
