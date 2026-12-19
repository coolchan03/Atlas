import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useAgentStore } from '../stores/agentStore';
import { agentSettings, uniqueMemories } from '../configuration/checkpoints';
import { AgentLabPanel } from './AgentLabPanel';
import { ConfigurationCheckpoints } from './ConfigurationCheckpoints';
import { FONT_SIZE } from '../constants';

export function AgentWorkbench({ agentId, onRestore }: { agentId: string; onRestore: () => void }) {
  const { colors } = useTheme();
  const agent = useAgentStore(s => s.agents.find(a => a.id === agentId));
  if (!agent) return null;
  const update = useAgentStore.getState().updateAgent;
  const read = () => useAgentStore.getState().getAgent(agentId) ?? agent;
  const changeMemory = (index: number, previous: string, next: string) => {
    const current = read().memories ?? [];
    if (current[index] !== previous) return;
    update(agentId, { memories: current.flatMap((m, i) => i !== index ? [m] : next.trim() ? [next.trim().slice(0, 2000)] : []) });
  };
  return <View style={styles.panel}>
    <ConfigurationCheckpoints history={agent.configurationHistory} readSaved={() => agentSettings(read())} save={configurationHistory => update(agentId, { configurationHistory })} restore={saved => {
      const settings = agentSettings(read());
      const clearMissing = Object.fromEntries(Object.keys(settings).filter(k => !(k in saved)).map(k => [k, undefined]));
      update(agentId, { ...settings, ...saved, ...clearMissing });
      onRestore();
    }} />
    <AgentLabPanel agentId={agentId} />
    {!!agent.memories?.length && <View style={styles.panel}>
      <Text style={[styles.title, { color: colors.text }]}>Remembered about you</Text>
      <Text style={{ color: colors.textSecondary }}>Edit a memory, delete it, or consolidate exact duplicates.</Text>
      <TouchableOpacity onPress={() => update(agentId, { memories: uniqueMemories(read().memories ?? []) })}><Text style={{ color: colors.primary }}>Consolidate duplicates</Text></TouchableOpacity>
      {agent.memories.map((m, i) => <View key={`${i}-${m}`} style={styles.row}>
        <TextInput defaultValue={m} multiline style={[styles.memory, { color: colors.text }]} onEndEditing={e => changeMemory(i, m, e.nativeEvent.text)} accessibilityLabel={`Edit memory ${i + 1}`} />
        <TouchableOpacity style={styles.delete} accessibilityLabel={`Delete memory ${i + 1}`} onPress={() => changeMemory(i, m, '')}><Icon name="x" size={16} color={colors.error} /></TouchableOpacity>
      </View>)}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8, paddingVertical: 8 },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memory: { flex: 1, fontSize: FONT_SIZE.subtitle },
  delete: { padding: 8 },
});
