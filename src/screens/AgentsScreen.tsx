import React from 'react';
import { useWideLayout } from '../hooks/useWideLayout';
import { View, Text, SectionList, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { isHiddenAgent, isPal, useAgentStore, Agent } from '../stores/agentStore';
import { AgentPortrait } from '../agents/AgentPortrait';
import { agentCategoryLabel } from '../agents/agentArt';

/** Agents and pals: personas with their own system prompts. Agents get work done; pals are characters to talk or role-play with. Tap the circle to make one active. */
export const AgentsScreen: React.FC<{
  embedded?: boolean;
  /** Title over the list (the Agents destination calls it Agents). */
  title?: string;
  /** Rows shown above the sections, scrolling with them (the Atlas emergency agent on the Agents destination). */
  listHeader?: React.ReactElement;
  /** One short line instead of the long explanation, for a phone. */
  shortHelp?: boolean;
  /** Extra header controls shown before the new Agent and Pal buttons. */
  headerAccessory?: React.ReactElement;
}> = ({ embedded = false, title = 'Agents & pals', listHeader, shortHelp = false, headerAccessory }) => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const wide = useWideLayout();
  const styles = useThemedStyles(createStyles);
  const agents = useAgentStore((s) => s.agents);
  const activeAgentId = useAgentStore((s) => s.activeAgentId);
  const setActiveAgent = useAgentStore((s) => s.setActiveAgent);
  const byName = (a: Agent, b: Agent) => a.name.localeCompare(b.name);
  const sections = [
    { title: 'Agents', hint: 'Get work done', data: agents.filter((a) => !isPal(a) && !isHiddenAgent(a)).sort(byName) },
    { title: 'Specialists', hint: 'Experts the helpers can ask for a focused answer', data: agents.filter((a) => !isPal(a) && isHiddenAgent(a) && a.id !== 'field-id').sort(byName) },
    { title: 'Pals', hint: 'Characters to talk or role-play with', data: agents.filter(isPal).sort(byName) },
  ];

  const renderItem = ({ item }: { item: Agent }) => {
    const active = item.id === activeAgentId;
    return (
      <TouchableOpacity style={styles.card} onPress={() => navigation.navigate('AgentEdit', { agentId: item.id })} activeOpacity={0.75}>
        <AgentPortrait agent={item} size={44} decorative testID={`agent-portrait-${item.id}`} />
        <View style={styles.cardText}>
          <Text style={styles.name}>{item.name}{active ? '  (active)' : ''}</Text>
          <Text style={styles.category}>{agentCategoryLabel(item)}</Text>
          {!!item.description && <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>}
        </View>
        <TouchableOpacity onPress={() => setActiveAgent(active ? null : item.id)} hitSlop={10} style={styles.radioWrap} accessibilityLabel={active ? 'Active agent' : 'Use this agent'}>
          <Icon name={active ? 'check-circle' : 'circle'} size={22} color={active ? colors.primary : colors.textMuted} />
        </TouchableOpacity>
        <Icon name="chevron-right" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={embedded ? [] : ['top']}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        <View style={styles.headerButtons}>
          {headerAccessory}
          <TouchableOpacity onPress={() => navigation.navigate('AgentEdit', {})} style={styles.addButton} accessibilityLabel="New agent">
            <Icon name="plus" size={18} color={colors.primary} />
            <Text style={styles.addText}>Agent</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('AgentEdit', { kind: 'pal' })} style={styles.addButton} accessibilityLabel="New pal">
            <Icon name="plus" size={18} color={colors.primary} />
            <Text style={styles.addText}>Pal</Text>
          </TouchableOpacity>
        </View>
      </View>
      <Text style={styles.help} numberOfLines={shortHelp ? 2 : undefined}>
        {shortHelp ? 'Tap the circle to choose who answers in every chat. Tap an agent to change it.' : <>An agent gets work done (its instructions say how). A pal is a character to talk or role-play with.
        Projects hold your chats and documents. Tap the circle to choose who answers in every chat. Tap again for none.</>}
      </Text>
      <SectionList sections={sections} ListHeaderComponent={listHeader} keyExtractor={(a) => a.id} renderItem={renderItem} stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.sectionHint}>{section.hint}</Text>
          </View>
        )}
        renderSectionFooter={({ section }) => (section.data.length || section.title === 'Specialists' ? null : <Text style={styles.sectionHint}>None yet. Use the + button above.</Text>)}
        contentContainerStyle={[styles.list, wide.column]} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, paddingHorizontal: SPACING.lg, paddingTop: SPACING.md },
  title: { ...TYPOGRAPHY.h1, color: colors.text },
  headerButtons: { flexDirection: 'row' as const },
  addButton: { flexDirection: 'row' as const, alignItems: 'center' as const, padding: SPACING.sm },
  addText: { ...TYPOGRAPHY.body, color: colors.primary, marginLeft: 4 },
  help: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, paddingHorizontal: SPACING.lg, marginTop: SPACING.sm, lineHeight: 18 },
  sectionHead: { marginBottom: SPACING.sm, marginTop: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h2, color: colors.text },
  sectionHint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginBottom: SPACING.sm },
  list: { padding: SPACING.lg, paddingBottom: 120 },
  card: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, backgroundColor: colors.surface, borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.md, ...shadows.small },
  radioWrap: { marginRight: SPACING.xs },
  cardText: { flex: 1 },
  name: { ...TYPOGRAPHY.body, color: colors.text, fontWeight: '400' as const },
  category: { ...TYPOGRAPHY.meta, color: colors.textMuted, marginTop: 2 },
  desc: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
});
