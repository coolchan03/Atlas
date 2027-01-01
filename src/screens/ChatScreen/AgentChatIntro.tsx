/**
 * Compact Agent chat intro (AG-01): one project/folder line, one expandable "What can this agent do?"
 * link, one Permissions line and one Resume saved run line. Details, writable folders and long-task
 * settings open in their own scrollable sheets, so the message list keeps its height.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { AppSheet } from '../../components/AppSheet';
import { WorkPermitBar } from '../../workcenter/ApprovalsPanel';
import { LongRunEntryCard } from '../../longrun/LongRunEntryCard';
import { LongTasksPanel } from '../../assistant/LongTasksPanel';
import { AgentComputerCard } from '../../assistant/AgentComputerCard';
import { agentModeScope } from '../../platform/agentScope';
import { currentTarget } from '../../platform/featureSupport';
import { useWorkFolder } from '../../coding/workFolder';

export interface AgentChatIntroProps {
  /** Agent chat or coding chat: both can use long runs and the work permit. */
  mode: 'agent' | 'code';
  /** The last request in this chat, offered as the long-run starter. */
  starter?: string;
  /** Name of the project this chat uses, when one is selected. */
  projectName?: string | null;
  /** Opens the project selector. Omitted in read-only uses. */
  onChangeProject?: () => void;
}

export const AgentChatIntro: React.FC<AgentChatIntroProps> = ({ mode, starter = '', projectName, onChangeProject }) => {
  const { colors } = useTheme();
  const [helpOpen, setHelpOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const target = currentTarget();
  const scope = agentModeScope(target);
  const workFolder = useWorkFolder((s) => s.folder);
  const folderLine = workFolder ? `Folder: ${workFolder}` : `Project: ${projectName || 'Default'}`;

  return (
    <View style={[styles.wrap, { borderColor: colors.border }]} testID="agent-chat-intro">
      <TouchableOpacity
        style={styles.projectRow}
        onPress={onChangeProject}
        disabled={!onChangeProject}
        accessibilityRole={onChangeProject ? 'button' : 'text'}
        accessibilityLabel={`${folderLine}${onChangeProject ? '. Change project' : ''}`}
        hitSlop={onChangeProject ? 6 : undefined}
        testID="agent-project-folder"
      >
        <Icon name="folder" size={14} color={colors.primary} />
        <Text style={[styles.projectText, { color: colors.textSecondary }]} numberOfLines={1}>{folderLine}</Text>
        {!!onChangeProject && <Icon name="chevron-down" size={14} color={colors.textMuted} />}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.row}
        onPress={() => setHelpOpen(true)}
        accessibilityRole="button"
        accessibilityState={{ expanded: helpOpen }}
        accessibilityLabel="What can this agent do?"
        testID="agent-what-can-it-do"
      >
        <Icon name="help-circle" size={16} color={colors.primary} />
        <Text style={[styles.rowLabel, { color: colors.primary }]}>What can this agent do?</Text>
        <Icon name="chevron-right" size={16} color={colors.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.row}
        onPress={() => setPermissionsOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Permissions. Ask before changes. Open permissions."
        testID="agent-permissions-row"
      >
        <Icon name="shield" size={16} color={colors.primary} />
        <Text style={[styles.rowLabel, { color: colors.text }]}>Permissions · Ask before changes</Text>
        <Icon name="chevron-right" size={16} color={colors.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.row}
        onPress={() => setSavedOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Resume saved run"
        testID="agent-saved-run-row"
      >
        <Icon name="rotate-ccw" size={16} color={colors.primary} />
        <Text style={[styles.rowLabel, { color: colors.text }]}>Resume saved run</Text>
        <Icon name="chevron-right" size={16} color={colors.textMuted} />
      </TouchableOpacity>

      <AppSheet visible={helpOpen} onClose={() => setHelpOpen(false)} title="What can this agent do?" enableDynamicSizing>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" testID="agent-help-scroll">
          {target === 'android' ? (
            <AgentComputerCard text={starter} />
          ) : (
            <>
              <Text style={[styles.helpText, { color: colors.textSecondary }]}>{scope.summary}</Text>
              {target === 'windows' && <AgentComputerCard text={starter} />}
            </>
          )}
          <Text style={[styles.helpText, { color: colors.textSecondary }]} testID="agent-required-access">
            {`Needs access: ${scope.permitted.slice(0, 3).join('; ')}.`}
          </Text>
        </ScrollView>
      </AppSheet>

      <AppSheet visible={permissionsOpen} onClose={() => setPermissionsOpen(false)} title="Permissions" enableDynamicSizing>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" testID="agent-permissions-scroll">
          <WorkPermitBar />
        </ScrollView>
      </AppSheet>

      <AppSheet visible={savedOpen} onClose={() => setSavedOpen(false)} title="Saved runs" enableDynamicSizing>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" testID="agent-saved-run-scroll">
          <LongRunEntryCard mode={mode === 'code' ? 'code' : 'agent'} starter={starter} />
          <LongTasksPanel starter={starter} onNavigate={() => setSavedOpen(false)} />
        </ScrollView>
      </AppSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  // Stretched: inside the centred empty chat the box otherwise shrank to the icons and hid every label.
  wrap: { alignSelf: 'stretch', marginHorizontal: SPACING.md, marginBottom: SPACING.sm, padding: SPACING.sm, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: SPACING.xxs },
  projectRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 36, paddingHorizontal: SPACING.xs },
  projectText: { ...TYPOGRAPHY.meta, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.xs },
  rowLabel: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  sheetScroll: { flexShrink: 1 },
  sheetContent: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg, gap: SPACING.sm },
  helpText: { ...TYPOGRAPHY.bodySmall },
});
