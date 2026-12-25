/** Tools > Web search: Agent Reach status and setup (https://github.com/Panniantong/Agent-Reach). */
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE, SPACING } from '../constants';
import { desktopExtrasAvailable } from '../windowsHost/host';
import { agentReachStatus } from '../agentReach/agentReach';
import { navigationRef } from '../utils/navigationRef';

const PHONE_NOTE = 'In-app channels work on every build: web, github, youtube, v2ex and bilibili. Sign-in channels (Reddit, X, Xiaohongshu, LinkedIn, BOSS, Xueqiu, Xiaoyuzhou, Facebook, Instagram) need the Agent-Reach CLI on a Windows PC, or Agent Reach Cloud at https://agent-reach.ai/mcp/ added as an MCP server on a phone.';
const WINDOWS_NOTE = 'In-app channels work here too: web, github, youtube, v2ex and bilibili. Sign-in channels use the Agent-Reach CLI on this PC. Install it with: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip then run: agent-reach setup. Add a channel with: agent-reach add <channel>. Sign in with: agent-reach login <channel>. Logins stay on this PC.';

/** Shows how Agent Reach works here and, on Windows, checks whether the local CLI is installed. */
export function AgentReachCard() {
  const { colors } = useTheme();
  const desktop = desktopExtrasAvailable();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    try {
      const result = await agentReachStatus();
      setStatus(result.message);
    } catch (error: any) {
      setStatus(`Failed: ${String(error?.message || error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="agent-reach-card" style={[st.card, { backgroundColor: colors.surface }]}>
      <Text style={[st.h, { color: colors.text }]}>Agent Reach</Text>
      <Text testID="agent-reach-mode" style={[st.p, { color: colors.textSecondary }]}>{desktop ? WINDOWS_NOTE : PHONE_NOTE}</Text>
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
          accessibilityLabel="Check Agent Reach status"
          onPress={() => { void check(); }}
          disabled={busy}
          style={[st.check, { borderColor: colors.primary }]}
        >
          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={[st.checkText, { color: colors.primary }]}>Check Agent Reach status</Text>}
        </TouchableOpacity>
      )}
      {!!status && <Text testID="agent-reach-status" style={[st.p, { color: colors.textSecondary }, st.status]}>{status}</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: 10, padding: 14, marginBottom: 14 },
  h: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginBottom: 4 },
  p: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  status: { marginTop: SPACING.sm },
  check: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', marginTop: SPACING.sm },
  checkText: { fontSize: FONT_SIZE.compact },
});
