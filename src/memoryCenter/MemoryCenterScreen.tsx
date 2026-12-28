/**
 * Memory and knowledge (addendum part 8): everything the assistant may remember, in one place, without a chat.
 * Search, see where each item came from, correct or remove it, approve suggestions, and open studied documents or a
 * project's knowledge. Reuses the existing stores; nothing is copied.
 */
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { DestinationList, type Destination } from '../shell/DestinationList';
import { go } from '../shell/destinations';
import { useAboutMe } from '../stores/aboutMeStore';
import { useAgentStore } from '../stores/agentStore';
import { usePins } from '../pins/store';
import { useAutoMemory } from '../stores/autoMemory';
import { useProjectStore } from '../stores/projectStore';
import { ACCESS_RULES, memoryEntries, memoryUseReason, projectKnowledgeRows, searchMemory, type MemoryEntry } from './memoryCenter';

const IconAction: React.FC<{ icon: string; label: string; testID: string; onPress: () => void }> = ({ icon, label, testID, onPress }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconButton}>
      <Icon name={icon} size={SIZES.icon.sm} color={colors.textSecondary} />
    </TouchableOpacity>
  );
};

export const MemoryCenterScreen: React.FC = () => {
  const { colors, shape } = useTheme();
  const navigation = useNavigation<any>();
  const memories = useAboutMe((s) => s.memories);
  const rules = useAboutMe((s) => s.memoryRules);
  const mode = useAboutMe((s) => s.memoryMode);
  const agents = useAgentStore((s) => s.agents);
  const pins = usePins((s) => s.pins);
  const pending = useAutoMemory((s) => s.pending);
  const projects = useProjectStore((s) => s.projects);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const results = searchMemory(memoryEntries({ memories, agents, pins }), query);
  const card = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }];
  const remove = (e: MemoryEntry) => Alert.alert('Forget this?', e.text, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Forget', style: 'destructive', onPress: () => {
      if (e.source === 'about-you' && e.index !== undefined) useAboutMe.getState().removeMemory(e.index);
      if (e.source === 'pin') usePins.getState().remove(e.key.slice(4));
    } },
  ]);
  const actions = (e: MemoryEntry) => {
    if (e.source === 'about-you' && e.index !== undefined) {
      const index = e.index;
      const paused = rules[e.text] === 'paused';
      return <><IconAction icon={paused ? 'play' : 'pause'} label={paused ? 'Include again' : 'Exclude'} testID={`memory-pause-${e.key}`} onPress={() => useAboutMe.getState().setMemoryRule(e.text, paused ? undefined : 'paused')} /><IconAction icon="edit-2" label="Correct" testID={`memory-edit-${e.key}`} onPress={() => setEditing({ index, text: e.text })} /><IconAction icon="trash-2" label="Forget" testID={`memory-forget-${e.key}`} onPress={() => remove(e)} /></>;
    }
    if (e.source === 'pin') {
      return <>{e.conversationId ? <IconAction icon="message-square" label="Open the chat" testID={`memory-open-${e.key}`} onPress={() => go('Chat', { conversationId: e.conversationId })} /> : null}<IconAction icon="trash-2" label="Unpin" testID={`memory-forget-${e.key}`} onPress={() => remove(e)} /></>;
    }
    return <IconAction icon="user" label="Open the agent" testID={`memory-agent-${e.key}`} onPress={() => go('AgentEdit', { agentId: e.agentId })} />;
  };
  const save = () => {
    if (!editing) return;
    if (!useAboutMe.getState().replaceMemory(editing.index, editing.text)) Alert.alert('Not saved', 'That is empty or already remembered.');
    else setEditing(null);
  };
  const places: Destination[] = [
    { id: 'studied', title: 'Studied documents', description: 'Files the assistant read and what it learned, with page references', icon: 'book', onPress: () => go('Knowledge') },
    { id: 'about', title: 'About you', description: 'Your details and the rules for when each memory is used', icon: 'user', onPress: () => go('AboutYou') },
  ];
  const projectRows = projectKnowledgeRows(projects);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Memory and knowledge" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="memory-center">
        <TextInput testID="memory-search" value={query} onChangeText={setQuery} placeholder="Search what is remembered" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search memory" style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]} />
        {pending.length > 0 && !query && (
          <View style={card} testID="memory-pending">
            <Text style={[styles.label, { color: colors.text }]}>Waiting for your OK ({pending.length})</Text>
            {pending.map((p) => (
              <View key={p.id} style={styles.entry}>
                <Text style={[styles.body, styles.flex, { color: colors.text }]}>{p.fact}</Text>
                <IconAction icon="check" label="Remember this" testID={`memory-approve-${p.id}`} onPress={() => useAutoMemory.getState().approve(p.id)} />
                <IconAction icon="x" label="Don't remember this" testID={`memory-dismiss-${p.id}`} onPress={() => useAutoMemory.getState().dismiss(p.id)} />
              </View>
            ))}
          </View>
        )}
        <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">Remembered ({results.length})</Text>
        {!results.length && <Text testID="memory-empty" style={[styles.meta, { color: colors.textMuted }]}>{query ? 'Nothing matches.' : 'Nothing remembered yet. Ask in a chat: "remember that..."'}</Text>}
        {results.map((e) => (
          <View key={e.key} style={card} testID={`memory-${e.key}`}>
            {editing && e.source === 'about-you' && editing.index === e.index ? (
              <View style={styles.entry}>
                <TextInput testID="memory-edit-input" value={editing.text} onChangeText={(text) => setEditing({ ...editing, text })} multiline accessibilityLabel="Correct this memory"
                  style={[styles.body, styles.flex, styles.editInput, { color: colors.text, borderColor: colors.borderFocus }]} />
                <IconAction icon="check" label="Save" testID="memory-edit-save" onPress={save} />
                <IconAction icon="x" label="Cancel" testID="memory-edit-cancel" onPress={() => setEditing(null)} />
              </View>
            ) : (
              <View style={styles.entry}>
                <View style={styles.flex}>
                  <Text style={[styles.body, { color: colors.text }]}>{e.text}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{e.from}</Text>
                  <Text testID={`memory-reason-${e.key}`} style={[styles.meta, { color: colors.textSecondary }]}>{`Source: ${e.source === 'about-you' ? 'Saved memory' : e.source === 'agent' ? 'Agent memory' : 'Pinned reply'} · Scope: ${e.source === 'about-you' ? 'regular & project chats' : e.source === 'agent' ? 'this agent\'s chats' : 'chats with pins'} · ${memoryUseReason({ source: e.source, mode, rule: rules[e.text] }).reason}`}</Text>
                </View>
                {actions(e)}
              </View>
            )}
          </View>
        ))}
        <DestinationList heading="Knowledge" items={places} />
        {projectRows.length > 0 && (
          <DestinationList heading="Project knowledge" items={projectRows.map((p): Destination => ({
            id: `project-${p.id}`, title: p.name, icon: p.locked ? 'lock' : 'folder',
            description: p.locked ? 'Locked project: open it to see its knowledge' : 'Files and notes this project\'s chats can read',
            onPress: () => go(p.locked ? 'ProjectDetail' : 'KnowledgeBase', { projectId: p.id }),
          }))} />
        )}
        <View style={card} testID="memory-access">
          <Text style={[styles.label, { color: colors.text }]}>Which chats can use this</Text>
          {ACCESS_RULES.map((r) => (
            <Text key={r.id} style={[styles.meta, { color: colors.textSecondary }]}><Text style={{ color: colors.text }}>{r.title}: </Text>{r.text}</Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.xxl },
  search: { ...TYPOGRAPHY.body, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  card: { borderWidth: StyleSheet.hairlineWidth, padding: SPACING.md, gap: SPACING.xs },
  entry: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  editInput: { borderWidth: 1, padding: SPACING.sm },
  label: { ...TYPOGRAPHY.label },
  body: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  heading: { ...TYPOGRAPHY.meta, textTransform: 'uppercase', marginTop: SPACING.sm },
  iconButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
});
