import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useChatStore } from '../stores/chatStore';
import { approveCompactions, dismissCompactions, useCompactionProposal } from './compactionProposal';

/** The chats an overnight run suggested compacting. Each one is kept until the person approves the list; nothing changes before that. */
export function CompactionProposalCard() {
  const { colors } = useTheme();
  const chatIds = useCompactionProposal((s) => s.chatIds);
  const conversations = useChatStore((s) => s.conversations);
  const [picked, setPicked] = useState<string[] | null>(null);
  if (!chatIds?.length) return null;

  const chats = chatIds.map((id) => conversations.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  const selected = picked ?? chats.map((c) => c.id);
  const toggle = (id: string) => setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <View style={styles.box} testID="compaction-proposal">
      <Text style={[styles.text, { color: colors.text }]}>Chats suggested for compacting: approve the ones you want. Nothing changes until you do.</Text>
      {chats.map((c) => {
        const on = selected.includes(c.id);
        return (
          <TouchableOpacity key={c.id} onPress={() => toggle(c.id)} style={styles.row} testID={`compaction-pick-${c.id}`} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <Feather name={on ? 'check-square' : 'square'} size={16} color={colors.text} />
            <Text style={[styles.text, { color: colors.text }]}>{c.title}</Text>
          </TouchableOpacity>
        );
      })}
      <Button title="Compact selected chats" onPress={() => { void approveCompactions(selected); setPicked(null); }} disabled={!selected.length} testID="compaction-approve" />
      <Button title="Not now" variant="outline" onPress={() => { dismissCompactions(); setPicked(null); }} testID="compaction-dismiss" />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
});
