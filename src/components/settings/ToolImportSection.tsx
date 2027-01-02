import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { Button } from '../Button';
import { pickToolImport, saveToolImport } from '../../imports/readToolImport';
import type { ToolImportItem, ToolImportPlan } from '../../imports/toolImport';
import { isScreenShown } from '../../platform/featureSupport';

const KIND_NAMES: Record<ToolImportItem['kind'], string> = { skill: 'Skill', prompt: 'Saved prompt', agent: 'Agent', server: 'MCP server' };

/** Brings skills, commands, agents, instructions and MCP server lists over from Claude, Codex, OpenClaw, Cursor or VS Code. */
export function ToolImportSection() {
  const { colors } = useTheme();
  const [plan, setPlan] = useState<ToolImportPlan | null>(null);
  const [off, setOff] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  // MCP servers have no screen on some versions of the app, so they are not offered there.
  const items = (plan?.items ?? []).filter((i) => i.kind !== 'server' || isScreenShown('McpServers'));
  const chosen = items.filter((_, i) => !off.includes(i));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (e) { Alert.alert('Could not import', (e as Error).message); } finally { setBusy(false); }
  };
  const choose = () => run(async () => { const next = await pickToolImport(); if (next) { setPlan(next); setOff([]); } });
  const add = () => run(async () => {
    const { added, failed } = await saveToolImport(chosen);
    setPlan(null);
    Alert.alert(`${added} added`, failed.length ? `Not added:\n${failed.slice(0, 6).join('\n')}` : 'MCP servers are switched off until you turn them on.');
  });

  return (
    <View style={[styles.card, { borderColor: colors.border }]} testID="tool-import">
      <Text style={[styles.heading, { color: colors.text }]}>Bring from another AI app</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>Choose a zip of a .claude, .codex or .openclaw folder, or files such as SKILL.md, CLAUDE.md, config.toml or an MCP JSON file. You review the list before anything is added.</Text>
      <Button title={busy ? 'Working…' : 'Choose files'} disabled={busy} onPress={() => { void choose(); }} testID="tool-import-pick" />
      {plan && !items.length && !plan.unsupported.length ? <Text style={[styles.body, { color: colors.textMuted }]}>Nothing Atlantis can use was found in those files.</Text> : null}
      {items.map((item, i) => (
        <TouchableOpacity key={`${item.kind}-${item.from}-${item.name}`} style={[styles.row, { borderColor: colors.border }]} testID={`tool-import-item-${i}`}
          accessibilityRole="checkbox" accessibilityState={{ checked: !off.includes(i) }}
          onPress={() => setOff((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i]))} accessibilityLabel={`${off.includes(i) ? "Not selected" : "Selected"}: ${KIND_NAMES[item.kind]} ${item.name} from ${item.from}`}>
          <Icon name={off.includes(i) ? 'square' : 'check-square'} size={18} color={colors.primary} />
          <View style={styles.grow}>
            <Text style={[styles.body, { color: colors.text }]}>{item.name}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{KIND_NAMES[item.kind]} from {item.from}</Text>
            {item.kind === 'server' && item.note ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{item.note}</Text> : null}
          </View>
        </TouchableOpacity>
      ))}
      {plan?.unsupported.length ? (
        <View testID="tool-import-unsupported">
          <Text style={[styles.body, { color: colors.text }]}>Not imported</Text>
          {plan.unsupported.slice(0, 12).map((u) => <Text key={u.from + u.why} style={[styles.meta, { color: colors.textMuted }]}>{u.from}: {u.why}</Text>)}
        </View>
      ) : null}
      {items.length ? <Button title={`Add ${chosen.length} selected`} disabled={busy || !chosen.length} onPress={() => { void add(); }} testID="tool-import-add" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm, marginVertical: SPACING.sm },
  heading: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', gap: SPACING.sm, borderWidth: 1, borderRadius: 8, padding: SPACING.sm },
  grow: { flex: 1 },
});
