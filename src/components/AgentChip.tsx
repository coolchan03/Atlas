import React, { useState } from 'react';
import { Modal, Text, TouchableOpacity, View, ScrollView, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { isHiddenAgent, useAgentStore, type Agent } from '../stores/agentStore';
import { scrim } from '../design/hues';
import { FONT_SIZE } from '../constants';
import { AgentPortrait } from '../agents/AgentPortrait';

const BACKGROUNDCOLOR_RGBA_0_0_0_0_45 = scrim(0.45);


/** Chat header: shows the active agent; tap to switch agents (or none). */
export function AgentChip({ styles, colors, onSelect }: { styles: any; colors: any; onSelect?: (agentId: string | null) => void }) {
  const [open, setOpen] = useState(false);
  // Specialists (Writer, Repair Helper, Home Chef...) are used by the helpers, not picked for a chat; the one already chosen stays listed.
  const activeAgentId = useAgentStore((s) => s.activeAgentId);
  const agents = useAgentStore((s) => s.agents).filter((a) => !isHiddenAgent(a) || a.id === activeAgentId);
  const activeId = useAgentStore((s) => s.activeAgentId);
  const setActive = useAgentStore((s) => s.setActiveAgent);
  const active = agents.find((a) => a.id === activeId);
  const rows: Array<{ key: string; id: string | null; name: string; description?: string; agent?: Agent }> = [
    { key: 'none', id: null, name: 'No agent', description: 'Use the project or default instructions' },
    ...agents.map((agent) => ({ key: agent.id, id: agent.id as string | null, name: agent.name, description: agent.description, agent })),
  ];
  const pick = (id: string | null) => { setActive(id); onSelect?.(id); setOpen(false); };
  return (
    <>
      <TouchableOpacity style={styles.headerProjectRow} onPress={() => setOpen(true)} testID="agent-selector" accessibilityLabel={`Choose agent. Current: ${active ? active.name : "No agent"}`}>
        {active
          ? <AgentPortrait agent={active} size={20} decorative testID="agent-selector-portrait" />
          : <Icon name="user" size={11} color={colors.textMuted} />}
        <Text style={[styles.headerSubtitle, { color: active ? colors.primary : colors.textMuted }]} numberOfLines={1}>
          {active ? active.name : 'No agent'}
        </Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={local.backdrop} activeOpacity={1} onPress={() => setOpen(false)} accessibilityLabel="Close agent picker">
          <View style={[local.sheet, { backgroundColor: colors.surface }]}>
            <Text style={[local.title, { color: colors.text }]}>Choose agent</Text>
            <ScrollView style={local.list}>
              {rows.map((a) => {
                const on = a.id === activeId;
                return (
                  <TouchableOpacity key={a.key} style={local.row} onPress={() => pick(a.id)} accessibilityLabel={`Choose agent ${a.name}`}>
                    <Icon name={on ? 'check-circle' : 'circle'} size={18} color={on ? colors.primary : colors.textMuted} />
                    {a.agent ? <View style={local.portraitWrap}><AgentPortrait agent={a.agent} size={28} decorative testID={`agent-picker-portrait-${a.key}`} /></View> : null}
                    <View style={local.rowText}>
                      <Text style={[{ color: colors.text }, local.agentName]}>{a.name}</Text>
                      {!!a.description && <Text style={[{ color: colors.textSecondary }, local.agentDescription]} numberOfLines={1}>{a.description}</Text>}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <Text style={[local.hint, { color: colors.textMuted }]}>Create and edit agents in the Agents tab.</Text>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: BACKGROUNDCOLOR_RGBA_0_0_0_0_45, justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: 12, padding: 16, maxHeight: '70%', width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontSize: FONT_SIZE.section, fontWeight: '400', marginBottom: 8 },
  list: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  portraitWrap: { marginLeft: 8 },
  rowText: { marginLeft: 12, flex: 1 },
  hint: { fontSize: FONT_SIZE.small, marginTop: 8 },
  agentName: { fontSize: FONT_SIZE.bodyLarge },
  agentDescription: { fontSize: FONT_SIZE.small },
});
