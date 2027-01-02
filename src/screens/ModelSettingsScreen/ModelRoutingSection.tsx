import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { useAppStore } from '../../stores';
import { useModelRouting } from '../../stores/modelRoutingStore';
import { EmptyState } from '../../components/EmptyState';
import { FONT_SIZE, SPACING } from '../../constants';

type PickerKind = 'quickModelId' | 'deepModelId';

export function ModelRoutingSection() {
  const { colors } = useTheme();
  const prefs = useModelRouting();
  const models = useAppStore((s) => s.downloadedModels);
  const [editing, setEditing] = useState<PickerKind | null>(null);
  const label = (id: string | null) => models.find((m) => m.id === id)?.name ?? (id ? 'Model unavailable' : 'Keep current model');
  const selectedId = editing === 'quickModelId' ? prefs.quickModelId : editing === 'deepModelId' ? prefs.deepModelId : null;
  const stale = [prefs.quickModelId, prefs.deepModelId].some((id) => !!id && !models.some((m) => m.id === id));
  const choiceRow = (id: string | null, name: string, testID: string) => {
    const on = selectedId === id;
    return (
      <TouchableOpacity
        key={id ?? 'keep'}
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ selected: on }}
        style={s.pickRow}
        testID={testID}
        onPress={() => { if (editing) { prefs.setRouting({ [editing]: id }); setEditing(null); } }}
      >
        <View style={s.choiceRow}>
          <Text style={[s.flex, { color: colors.text }]}>{name}</Text>
          {on ? <Icon name="check" size={18} color={colors.primary} /> : null}
        </View>
      </TouchableOpacity>
    );
  };
  return <View style={[s.box, { borderColor: colors.border }]} testID="model-routing-settings">
    <View style={s.row}>
      <Text style={[s.heading, s.flex, { color: colors.text }]} accessibilityRole="header">Smart local text routing</Text>
      <Switch accessibilityLabel="Smart local text routing" accessibilityState={{ checked: prefs.enabled }} value={prefs.enabled} onValueChange={enabled => prefs.setRouting({ enabled })} testID="model-routing-enabled"
        trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={prefs.enabled ? colors.primary : colors.textMuted} />
    </View>
    <Text style={[s.note, { color: colors.textSecondary }]}>Optional. Atlantis matches simple questions and complex requests to the installed models you choose. It keeps your current model for ambiguous requests, remote chats and media conversations. Model loading still uses the normal memory safeguards.</Text>
    {stale && <Text style={[s.note, { color: colors.warning }]} testID="route-unavailable" accessibilityRole="alert">A chosen routing model is no longer downloaded. Choose another model or keep the current model.</Text>}
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Quick questions model: ${label(prefs.quickModelId)}`}
      accessibilityHint="Shows models for quick questions"
      accessibilityState={{ expanded: editing === 'quickModelId' }}
      onPress={() => setEditing(editing === 'quickModelId' ? null : 'quickModelId')}
      style={s.pickRow}
      testID="route-quick-picker"
    >
      <Text style={{ color: colors.primary }}>Quick questions: {label(prefs.quickModelId)}</Text>
    </TouchableOpacity>
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Complex tasks model: ${label(prefs.deepModelId)}`}
      accessibilityHint="Shows models for complex tasks"
      accessibilityState={{ expanded: editing === 'deepModelId' }}
      onPress={() => setEditing(editing === 'deepModelId' ? null : 'deepModelId')}
      style={s.pickRow}
      testID="route-deep-picker"
    >
      <Text style={{ color: colors.primary }}>Complex tasks: {label(prefs.deepModelId)}</Text>
    </TouchableOpacity>
    {editing && <View style={s.choices}>
      {choiceRow(null, 'Keep current model', 'route-keep-current')}
      {models.map((m) => choiceRow(m.id, m.name, `route-model-${m.id}`))}
      {!models.length && <EmptyState icon="cpu" title="No downloaded text models" body="Download a text model on the Models screen to route tasks to it." />}
    </View>}
  </View>;
}
const s = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.md, marginVertical: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  heading: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  note: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  choices: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  pickRow: { minHeight: 48, justifyContent: 'center' as const },
  choiceRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
});
