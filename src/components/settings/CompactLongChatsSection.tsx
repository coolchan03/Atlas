import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { Button } from '../Button';
import { TYPOGRAPHY, SPACING } from '../../constants';
import { useChatStore } from '../../stores/chatStore';
import { contextCompactionService, pendingMessages } from '../../services/contextCompaction';
import { planCompactAll, compactSelected, LONG_CHAT_CHARS, KEEP_LAST_MESSAGES, type CompactCandidate } from '../../services/compactAllPlan';
import { compactionRefusalText } from '../../services/compactionRules';

/** Lists the long chats, with whether the compaction rules allow each, and compacts only the ones the person selects. Nothing changes before that. */
export function CompactLongChatsSection() {
  const { colors } = useTheme();
  const [candidates, setCandidates] = useState<CompactCandidate[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const scan = () => {
    const chats = useChatStore.getState().conversations.map(c => {
      const pending = pendingMessages(c);
      return { id: c.id, title: c.title || 'Chat', pending: pending.length, chars: pending.reduce((n, m) => n + String(m.content ?? '').length, 0) };
    });
    setCandidates(planCompactAll(chats, id => contextCompactionService.factsFor(id)));
    setSelected(new Set());
  };

  const toggle = (c: CompactCandidate) => {
    if (c.refusal && c.refusal !== 'therapy-needs-yes') return;
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(c.id)) next.delete(c.id); else next.add(c.id);
      return next;
    });
  };

  const run = () => {
    const ids = [...selected];
    const explicitYes = new Set(candidates?.filter(c => c.refusal === 'therapy-needs-yes' && selected.has(c.id)).map(c => c.id) ?? []);
    Alert.alert('Compact these chats?', `${ids.length} chat${ids.length === 1 ? '' : 's'} will keep their last ${KEEP_LAST_MESSAGES} messages word for word, and the rest will be folded into a summary. Older messages stay in the chat history.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Compact', onPress: () => { void doCompact(ids, explicitYes); } },
    ]);
  };

  const doCompact = async (ids: string[], explicitYes: Set<string>) => {
    setBusy(true);
    try {
      const result = await compactSelected(ids, (id, keep, yes) => contextCompactionService.compactNow(id, keep, yes), explicitYes);
      Alert.alert('Compaction finished', `${result.compacted} compacted, ${result.refused} left as they were, ${result.failed} failed.`);
      scan();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.card, { borderColor: colors.border }]}>
      <Text style={[TYPOGRAPHY.h3, { color: colors.text }]}>Compact long chats</Text>
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.textSecondary }]}>
        A chat whose unsummarised messages add up to about {Math.round(LONG_CHAT_CHARS / 1000)} thousand characters or more can be compacted. Size, not the number of chats, decides. You choose which ones; nothing changes until you confirm.
      </Text>
      <Button title={candidates ? 'Scan again' : 'Find long chats'} disabled={busy} onPress={scan} testID="compact-scan" />
      {candidates && candidates.length === 0 && <Text style={[TYPOGRAPHY.meta, { color: colors.textMuted }]}>No chat is long enough yet.</Text>}
      {candidates?.map(c => {
        const blocked = !!c.refusal && c.refusal !== 'therapy-needs-yes';
        return (
          <TouchableOpacity key={c.id} disabled={blocked || busy} onPress={() => toggle(c)} testID={`compact-row-${c.id}`} style={s.row} accessibilityLabel={`${selected.has(c.id) ? "Deselect" : "Select"} ${c.title} for compaction`}>
            <Text style={[TYPOGRAPHY.body, { color: blocked ? colors.textMuted : colors.text }]}>
              {selected.has(c.id) ? '[x] ' : '[ ] '}{c.title} ({c.pending} messages, {Math.round(c.chars / 1000)} thousand characters)
            </Text>
            {c.refusal && <Text style={[TYPOGRAPHY.meta, { color: colors.textMuted }]}>{compactionRefusalText(c.refusal)}</Text>}
          </TouchableOpacity>
        );
      })}
      {candidates && candidates.some(c => !c.refusal) && (
        <Button title="Select every chat that is allowed" variant="outline" disabled={busy} onPress={() => setSelected(new Set(candidates.filter(c => !c.refusal).map(c => c.id)))} testID="compact-select-all" />
      )}
      {candidates && candidates.some(c => !c.refusal || c.refusal === 'therapy-needs-yes') && (
        <Button title={`Compact ${selected.size} selected`} disabled={busy || selected.size === 0} onPress={run} testID="compact-run" />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: SPACING.md, borderWidth: 1, borderRadius: 12, gap: SPACING.sm, marginVertical: SPACING.sm },
  row: { paddingVertical: SPACING.xs, gap: SPACING.xs },
});
