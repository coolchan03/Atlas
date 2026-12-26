/** Tools > Web search: Agent Reach status and setup (https://github.com/Panniantong/Agent-Reach, MIT). */
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE, SPACING } from '../constants';
import { desktopExtrasAvailable } from '../windowsHost/host';
import { agentReachStatus, channelStateLabel, type AgentReachStatus } from '../agentReach/agentReach';
import { AGENT_REACH_CHANNELS } from '../agentReach/channels';
import { navigationRef } from '../utils/navigationRef';

const IN_APP_IDS = AGENT_REACH_CHANNELS.filter((channel) => channel.mode === 'in-app');
const IN_APP_LABELS = IN_APP_IDS.map((channel) => channel.label).join(', ');
const PHONE_NOTE = 'In-app channels work on every build: web, github, youtube, v2ex and bilibili. Sign-in channels (Reddit, X, Xiaohongshu, LinkedIn, BOSS, Xueqiu, Xiaoyuzhou, Facebook, Instagram) need the Agent-Reach CLI on a Windows PC, or Agent Reach Cloud at https://agent-reach.ai/mcp/ added as an MCP server on a phone. They need the site account and may be blocked or changed by the site at any time.';
const WINDOWS_NOTE = 'In-app channels work here too: web, github, youtube, v2ex and bilibili. Sign-in channels use the Agent-Reach CLI on this PC. Install it with: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip then run: agent-reach setup. Add a channel with: agent-reach add <channel>. Sign in with: agent-reach login <channel>. Logins stay on this PC. Check the CLI to see which channels are ready; a channel can be blocked or changed by the site at any time.';

/** Shows how Agent Reach works here and, on Windows, checks which CLI channels are ready. */
export function AgentReachCard() {
  const { colors } = useTheme();
  const desktop = desktopExtrasAvailable();
  const [status, setStatus] = useState<AgentReachStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await agentReachStatus();
      setStatus(result);
    } catch (err: any) {
      setStatus(null);
      setError(`Failed: ${String(err?.message || err)}`);
    } finally {
      setBusy(false);
    }
  };

  const channelStates = status?.channelStates ?? [];

  return (
    <View testID="agent-reach-card" style={[st.card, { backgroundColor: colors.surface }]}>
      <Text style={[st.h, { color: colors.text }]}>Agent Reach</Text>
      <Text testID="agent-reach-mode" style={[st.p, { color: colors.textSecondary }]}>{desktop ? WINDOWS_NOTE : PHONE_NOTE}</Text>
      <Text testID="agent-reach-in-app" style={[st.ready, { color: colors.textSecondary }]}>
        {`Ready on this device now: ${IN_APP_LABELS}.`}
      </Text>
      {desktop && !status && !error && (
        <Text testID="agent-reach-cli-wait" style={[st.p, { color: colors.textMuted }]}>
          Sign-in channels are not checked yet. Tap the button below to see if the CLI is installed and which channels are signed in.
        </Text>
      )}
      <TouchableOpacity
        testID="agent-reach-open-mcp"
        accessibilityRole="button"
        accessibilityLabel="Open MCP servers to add Agent Reach Cloud"
        onPress={() => { if (navigationRef.isReady()) (navigationRef as unknown as { navigate: (name: string) => void }).navigate('McpServers'); }}
        style={[st.check, { borderColor: colors.border }]}
      >
        <Text style={[st.checkText, { color: colors.text }]}>Open MCP servers</Text>
      </TouchableOpacity>
      {desktop && (
        <TouchableOpacity
          testID="agent-reach-check"
          accessibilityRole="button"
          accessibilityLabel="Check Agent-Reach CLI status"
          accessibilityHint="Checks whether the local CLI is installed and lists sign-in channels with their login state"
          onPress={() => { void check(); }}
          disabled={busy}
          style={[st.check, { borderColor: colors.primary }]}
        >
          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={[st.checkText, { color: colors.primary }]}>Check Agent-Reach CLI status</Text>}
        </TouchableOpacity>
      )}
      {!!status && (
        <Text testID="agent-reach-status" style={[st.p, { color: colors.textSecondary }, st.status]}>{status.message}</Text>
      )}
      {!!status && status.installed && channelStates.length > 0 && (
        <View testID="agent-reach-channel-list" style={st.channels}>
          {channelStates.map((channel) => (
            <Text
              key={channel.id}
              testID={`agent-reach-channel-${channel.id}`}
              accessibilityLabel={`${channel.label}: ${channelStateLabel(channel.state)}${channel.experimental ? ', experimental' : ''}`}
              style={[st.p, { color: channel.state === 'signed-in' ? colors.text : colors.textSecondary }]}
            >
              {`${channel.label}: ${channelStateLabel(channel.state)}${channel.experimental ? ' (experimental)' : ''}`}
            </Text>
          ))}
        </View>
      )}
      {!!status && status.installed && channelStates.length === 0 && (
        <Text testID="agent-reach-no-channel-list" style={[st.p, { color: colors.textSecondary }, st.status]}>
          The CLI did not list any sign-in channel login state. Run agent-reach channels in a terminal to check which channels are set up and signed in.
        </Text>
      )}
      {!!error && <Text testID="agent-reach-status" style={[st.p, { color: colors.error }, st.status]}>{error}</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: 10, padding: 14, marginBottom: 14, gap: SPACING.xs },
  h: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginBottom: 4 },
  p: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  ready: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  status: { marginTop: SPACING.sm },
  channels: { gap: 2, marginTop: SPACING.xs },
  check: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, minHeight: 48, justifyContent: 'center', marginTop: SPACING.sm },
  checkText: { fontSize: FONT_SIZE.compact },
});
