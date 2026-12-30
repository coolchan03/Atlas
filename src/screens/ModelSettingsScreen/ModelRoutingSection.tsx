import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { useAppStore } from '../../stores';
import { useModelRouting } from '../../stores/modelRoutingStore';
import { EmptyState } from '../../components/EmptyState';
import { FONT_SIZE } from '../../constants';

export function ModelRoutingSection() {
  const { colors } = useTheme();
  const prefs = useModelRouting();
  const models = useAppStore(s => s.downloadedModels);
  const [editing, setEditing] = useState<'quickModelId' | 'deepModelId' | null>(null);
  const label = (id: string | null) => models.find(m => m.id === id)?.name ?? (id ? 'Model unavailable' : 'Keep current model');
  return <View style={[s.box, { borderColor: colors.border }]} testID="model-routing-settings">
    <View style={s.row}>
      <Text style={[s.heading, s.flex, { color: colors.text }]}>Smart local text routing</Text>
      <Switch accessibilityLabel="Smart local text routing" value={prefs.enabled} onValueChange={enabled => prefs.setRouting({ enabled })} testID="model-routing-enabled"
        trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={prefs.enabled ? colors.primary : colors.textMuted} />
    </View>
    <Text style={[s.note, { color: colors.textSecondary }]}>Optional. Atlantis matches simple questions and complex requests to the installed models you choose. It keeps your current model for ambiguous requests, remote chats and media conversations. Model loading still uses the normal memory safeguards.</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: editing === 'quickModelId' }} onPress={() => setEditing(editing === 'quickModelId' ? null : 'quickModelId')} style={s.pickRow} testID="route-quick-picker">
      <Text style={{ color: colors.primary }}>Quick questions: {label(prefs.quickModelId)}</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: editing === 'deepModelId' }} onPress={() => setEditing(editing === 'deepModelId' ? null : 'deepModelId')} style={s.pickRow} testID="route-deep-picker">
      <Text style={{ color: colors.primary }}>Complex tasks: {label(prefs.deepModelId)}</Text>
    </TouchableOpacity>
    {editing && <View style={s.choices}>
      <TouchableOpacity accessibilityRole="button" style={s.pickRow} testID="route-keep-current" onPress={() => { prefs.setRouting({ [editing]: null }); setEditing(null); }}>
        <Text style={{ color: colors.text }}>Keep current model</Text>
      </TouchableOpacity>
      {models.map(m => <TouchableOpacity key={m.id} accessibilityRole="button" accessibilityState={{ selected: (editing === 'quickModelId' ? prefs.quickModelId : prefs.deepModelId) === m.id }} style={s.pickRow} testID={`route-model-${m.id}`} onPress={() => { prefs.setRouting({ [editing]: m.id }); setEditing(null); }}>
        <Text style={{ color: colors.text }}>{m.name}</Text>
      </TouchableOpacity>)}
      {!models.length && <EmptyState icon="cpu" title="No downloaded text models" body="Download a text model on the Models screen to route tasks to it." />}
    </View>}
  </View>;
}
const s = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 12, marginVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  heading: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  note: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  choices: { gap: 4, paddingVertical: 4 },
  pickRow: { minHeight: 48, justifyContent: 'center' as const },
});
