import React from 'react';
import { useInWideFrame } from '../../components/WideFrameContext';
import { useWideLayout } from '../../hooks/useWideLayout';
import { WebSearchSettings } from '../../components/WebSearchSettings';
import { ReadinessChecksCard } from '../../components/ReadinessChecksCard';
import { View, Text, Switch, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { TYPOGRAPHY, SPACING, FONT_SIZE } from '../../constants';
import { AVAILABLE_TOOLS } from '../../services/tools/registry';
import { toolOfferedHere } from '../../services/tools/shellTool';
import { currentTarget } from '../../platform/featureSupport';
import { useAppStore, useChatStore } from '../../stores';
import { useAgentStore } from '../../stores/agentStore';
import { resetChatTools, toggleChatTool, toolSourceFor, toolsForConversation, setChatToolGroup, withGroup, groupIsOn, TOOL_GROUPS, toolSections, PROJECT_TOOL_IDS, projectKindOf, projectToolIdsFor, canonicalizeToolIds } from '../../services/tools/chatTools';
import { useToolApprovals, setToolAllowedForChat, allowToolsForChat } from '../../services/tools/toolApprovals';
import { isCodingChatId } from '../../coding/codingRunApproval';
import { useToolKillSwitch } from '../../services/tools/killSwitch';
import { classifyTool, needsApproval } from '../../services/tools/toolPolicy';
import { blockedToolKeyRequirements, isToolKeyReady, toolKeyRequirement, useToolKeyState, type ToolKeyRequirement, type ToolKeyState } from '../../services/tools/toolCredentials';
import type { ThemeColors, ThemeShadows } from '../../theme';
import type { ToolDefinition } from '../../services/tools/types';
import { ExternalLinkFeedback, useExternalLink } from '../../components/ExternalLinkFeedback';
import { ConnectButton } from '../../connect/ConnectButton';
import { ChatLink } from '../../connect/ChatLink';

const NO_TOOLS: string[] = [];

/** One plain link that opens the real page where the person gets a missing key. */
const KeyLink: React.FC<{ requirement: ToolKeyRequirement; colors: ThemeColors; styles: any; testID: string }> = ({ requirement, colors, styles, testID }) => {
  const link = useExternalLink();
  return (
    <View>
      <TouchableOpacity
        onPress={() => { void link.open(requirement.getKeyUrl); }}
        style={styles.keyLink}
        accessibilityRole="link"
        accessibilityLabel={`${requirement.getKeyLabel} for ${requirement.service}`}
        testID={testID}
      >
        <Icon name="external-link" size={14} color={colors.primary} />
        <Text style={styles.keyLinkText}>{requirement.getKeyLabel}</Text>
      </TouchableOpacity>
      <ExternalLinkFeedback link={link} url={requirement.getKeyUrl} testID={testID} />
    </View>
  );
};

/** Plain warning and get-key links for any tools that cannot be turned on yet. */
const KeyNotes: React.FC<{ requirements: ToolKeyRequirement[]; colors: ThemeColors; styles: any; testID: string }> = ({ requirements, colors, styles, testID }) => (
  requirements.length ? (
    <View style={styles.keyBox}>
      {requirements.map((requirement) => (
        <View key={requirement.kind} style={styles.keyItem}>
          <Text style={styles.keyNeeded}>Needs {requirement.label}. {requirement.setupHint}</Text>
          <KeyLink requirement={requirement} colors={colors} styles={styles} testID={`${testID}-link-${requirement.kind}`} />
        </View>
      ))}
    </View>
  ) : null
);

/** The safe mode switch: on, the model gets no tools and the tool list is hidden. */
const SafeModeRow: React.FC<{ styles: any; colors: ThemeColors; on: boolean; onChange: (v: boolean) => void }> = ({ styles, colors, on, onChange }) => (
  <View style={styles.toolRow} testID="safe-mode-row">
    <View style={styles.toolInfo}>
      <Text style={styles.toolName}>Safe mode</Text>
      <Text style={styles.toolDescription}>
        {on ? 'On: no tools are sent to the model, and the tools are hidden until you turn safe mode off.' : 'Turn off every tool and background task for now.'}
      </Text>
    </View>
    <Switch accessibilityLabel="Safe mode" testID="safe-mode-switch" value={on} onValueChange={onChange}
      trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={on ? colors.primary : colors.textMuted} />
  </View>
);

/** Stops every running tool and background task, and refuses new tool calls, until the person releases it. */
const KillSwitchRow: React.FC<{ styles: any }> = ({ styles }) => {
  const engaged = useToolKillSwitch(st => st.engaged);
  const engage = useToolKillSwitch(st => st.engage);
  const release = useToolKillSwitch(st => st.release);
  return (
    <View style={styles.toolRow} testID="tool-kill-switch-row">
      <View style={styles.toolInfo}>
        <Text style={styles.toolName}>{engaged ? 'Tools are stopped' : 'Stop all tools'}</Text>
        <Text style={styles.toolDescription}>
          {engaged
            ? 'Tool use is off. Running tools were stopped and pending yes answers were cleared. Release to use tools again.'
            : 'Stops the reply being written, running tools, and background AI work (study, quizzes, learning paths) now. Holds new AI work until you release it, and clears every yes given to a chat for a tool.'}
        </Text>
      </View>
      <TouchableOpacity testID="tool-kill-switch" accessibilityRole="button" accessibilityLabel={engaged ? 'Release stopped tools' : 'Stop all tools'}
        onPress={engaged ? release : engage} style={styles.killButton}>
        <Text style={styles.killButtonText}>{engaged ? 'Release' : 'Stop all'}</Text>
      </TouchableOpacity>
    </View>
  );
};

/**
 * Full-page tool picker (replaces the old bottom-sheet drawer). Lists the
 * built-in tools as switches, plus permission groups at the top.
 */
/** The tools that need a yes in a chat, and whether every one of them is allowed there. */
function chatApprovalState(tools: { id: string }[], allowed: string[]): { ids: string[]; all: boolean } {
  const ids = tools.filter(t => needsApproval(classifyTool(t.id))).map(t => t.id);
  return { ids, all: ids.length > 0 && ids.every(t => allowed.includes(t)) };
}

/** One switch for a chat's yes answers: on allows every tool that needs one, off takes them all back. */
function setAllApprovedForChat(chatId: string, ids: string[], on: boolean): void {
  if (on) allowToolsForChat(chatId, ids);
  else ids.forEach(t => setToolAllowedForChat(chatId, t, false));
}

const IndividualToolList: React.FC<{
  sections: Array<{ id: string; label: string; tools: ToolDefinition[] }>;
  enabled: string[];
  keyState: ToolKeyState;
  styles: any;
  colors: ThemeColors;
  onToggle: (id: string) => void;
}> = ({ sections, enabled, keyState, styles, colors, onToggle }) => <>
  {sections.map(section => (
    <View key={section.id} testID={`tool-section-${section.id}`}>
      <Text style={styles.sectionHeading}>{section.label}</Text>
      {section.tools.map(tool => {
        const requirement = toolKeyRequirement(tool.id);
        const blocked = !!requirement && !isToolKeyReady(tool.id, keyState);
        const isEnabled = !blocked && enabled.includes(tool.id);
        return (
          <View key={tool.id} style={styles.toolRow} testID={`tool-picker-row-${tool.id}`}>
            <View style={styles.toolIcon}><Icon name={tool.icon} size={20} color={isEnabled ? colors.primary : colors.textMuted} /></View>
            <View style={styles.toolInfo}>
              <View style={styles.toolNameRow}>
                <Text style={styles.toolName} testID={`tool-picker-name-${tool.id}`}>{tool.displayName}</Text>
                {tool.requiresNetwork && <Icon name="wifi" size={12} color={colors.textMuted} style={styles.networkIcon} />}
                {blocked && <Icon name="lock" size={13} color={colors.textMuted} style={styles.networkIcon} />}
              </View>
              <Text style={styles.toolDescription}>{tool.description}</Text>
              {!blocked && <ChatLink starter={`Use the ${tool.displayName} tool to `} tools={[tool.id]} testID={`tool-chat-${tool.id}`} label={`Use ${tool.name} in a chat`} />}
              {blocked && requirement && (
                <View style={styles.keyBox}>
                  <Text style={styles.keyNeeded} testID={`tool-key-needed-${tool.id}`}>Needs {requirement.label}. {requirement.setupHint}</Text>
                  <KeyLink requirement={requirement} colors={colors} styles={styles} testID={`tool-key-link-${tool.id}`} />
                </View>
              )}
            </View>
            <Switch accessibilityLabel={`Use ${tool.name}`}
              testID={`tool-picker-switch-${tool.id}`}
              value={isEnabled}
              disabled={blocked}
              onValueChange={() => onToggle(tool.id)}
              trackColor={{ false: colors.border, true: `${colors.primary}80` }}
              thumbColor={isEnabled ? colors.primary : colors.textMuted}
            />
          </View>
        );
      })}
    </View>
  ))}
</>;

const IndividualToolDisclosure: React.FC<{
  safeMode: boolean;
  open: boolean;
  tools: ToolDefinition[];
  enabled: string[];
  keyState: ToolKeyState;
  styles: any;
  colors: ThemeColors;
  onToggleOpen: () => void;
  onToggleTool: (id: string) => void;
}> = ({ safeMode, open, tools, enabled, keyState, styles, colors, onToggleOpen, onToggleTool }) => (
  <>
    {!safeMode && <TouchableOpacity onPress={onToggleOpen} style={styles.individualTools} accessibilityRole="button" accessibilityLabel={open ? 'Hide individual capabilities' : 'Show individual capabilities'} accessibilityState={{ expanded: open }} testID="tools-individual-toggle">
      <Text style={styles.scopeReset}>{open ? 'Hide individual capabilities' : 'Show individual capabilities'}</Text>
      <Text style={styles.toolDescription}>Open this for a specific capability or finer control. Unrelated tools stay out of each model request.</Text>
    </TouchableOpacity>}
    <IndividualToolList sections={!safeMode && open ? toolSections(tools) : []} enabled={enabled} keyState={keyState} styles={styles} colors={colors} onToggle={onToggleTool} />
  </>
);

/** One switch for a chat's yes answers to the tools that change things: on allows all of them, off takes them all back. */
const ChatApprovalSwitch: React.FC<{ chatId: string; tools: { id: string }[]; allowed: string[] }> = ({ chatId, tools, allowed }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { ids, all } = chatApprovalState(tools, allowed);
  if (ids.length === 0) return null;
  return (
    <View style={styles.toolRow} testID="tool-approve-all-row">
      <View style={styles.toolInfo}>
        <Text style={styles.toolName}>Allow sensitive tools in this chat</Text>
        <Text style={styles.toolDescription}>Tools that change things, reach outside the phone, or read sensitive information run only while this is on.</Text>
      </View>
      <Switch accessibilityLabel="Allow sensitive tools in this chat" testID="tool-approve-all" value={all} onValueChange={(v) => setAllApprovedForChat(chatId, ids, v)}
        trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={all ? colors.primary : colors.textMuted} />
    </View>
  );
};

/** One switch for the coding-run permission in this chat: on allows the Coder's tools, off takes it back. */
const RunApprovalSwitch: React.FC<{ chatId: string }> = ({ chatId }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const granted = useToolApprovals((s) => !!(s.runGranted ?? {})[chatId]);
  return (
    <View style={styles.toolRow} testID="tool-run-approval-row">
      <View style={styles.toolInfo}>
        <Text style={styles.toolName}>Allow code runs in this chat</Text>
        <Text style={styles.toolDescription}>The Coder writes files, runs code, tests and commands without asking. Sending, GitHub changes and token MCP servers still ask. Turn this off to take the permission back.</Text>
      </View>
      <Switch accessibilityLabel="Allow code runs in this chat" testID="tool-run-approval" value={granted} onValueChange={(on) => {
        const store = useToolApprovals.getState();
        if (on) store.grantRun(chatId); else store.revokeRun(chatId);
      }}
        trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={granted ? colors.primary : colors.textMuted} />
    </View>
  );
};

// eslint-disable-next-line complexity -- the screen renders the header, scope note and tool groups.
export const ToolsScreen: React.FC = () => {
  const inWideFrame = useInWideFrame();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const wide = useWideLayout();
  const styles = useThemedStyles(createStyles);
  const [showIndividualTools, setShowIndividualTools] = React.useState(false);

  // Opened from a chat: the switches change that chat's tools only. From Settings: the app defaults.
  const conversationId = (useRoute().params as { conversationId?: string } | undefined)?.conversationId;
  const conv = useChatStore(st => (conversationId ? st.conversations.find(c => c.id === conversationId) : undefined));
  const agentName = useAgentStore(st => st.agents.find(a => a.id === conv?.agentId)?.name);
  const appTools = useAppStore(st => st.settings.enabledTools);
  const keyState = useToolKeyState();
  const rawEnabledTools = conv ? toolsForConversation(conv) : canonicalizeToolIds(appTools || []);
  // A keyed tool with no key is never shown as on, even if an old saved list still names it.
  const enabledTools = rawEnabledTools.filter(id => isToolKeyReady(id, keyState));
  const source = conv ? toolSourceFor(conv) : null;
  const updateSettings = useAppStore(st => st.updateSettings);
  const safeMode = !!useAppStore(st => st.settings.safeMode);
  const allowedHere = useToolApprovals(st => (conv ? st.allowedByChat[conv.id] ?? NO_TOOLS : NO_TOOLS));

  const handleToggleTool = (toolId: string) => {
    if (!isToolKeyReady(toolId, keyState)) return;
    if (conv) { toggleChatTool(conv.id, toolId); return; }
    const cur = canonicalizeToolIds(useAppStore.getState().settings.enabledTools || []);
    updateSettings({
      enabledTools: cur.includes(toolId) ? cur.filter(id => id !== toolId) : [...cur.filter(id => isToolKeyReady(id, keyState)), toolId],
    });
  };

  const inProject = !conv || !!conv.projectId;
  const kindTools = projectToolIdsFor(projectKindOf(conv?.projectId));
  const shownTools = AVAILABLE_TOOLS.filter(t => !t.hidden && toolOfferedHere(t) && (!PROJECT_TOOL_IDS.includes(t.id) || (inProject && (!conv || kindTools.includes(t.id)))));
  const toggleGroup = (tools: string[], on: boolean) => {
    // When turning a group on, drop keyed tools that have no key yet. When turning off, remove the whole group.
    const target = on ? tools.filter(id => isToolKeyReady(id, keyState)) : tools;
    if (on && target.length === 0) return;
    if (conv) { setChatToolGroup(conv.id, target, on); return; }
    const cur = canonicalizeToolIds(useAppStore.getState().settings.enabledTools || []).filter(id => isToolKeyReady(id, keyState));
    updateSettings({ enabledTools: withGroup(cur, target, on) });
  };
  const visibleGroups = toolSections(shownTools).map(g => {
    const tools = g.tools.map(t => t.id);
    return {
      id: g.id, label: g.label, tools,
      readyTools: tools.filter(id => isToolKeyReady(id, keyState)),
      blockedKeys: blockedToolKeyRequirements(tools, keyState),
    };
  });
  const allGroupTools = visibleGroups.flatMap(g => g.tools);
  const readyGroupTools = allGroupTools.filter(id => isToolKeyReady(id, keyState));
  const blockedGroupKeys = blockedToolKeyRequirements(allGroupTools, keyState);
  const resetToolsLabel = `Use ${conv?.agentId && agentName ? String(agentName).concat("'s") : 'the default'} tools again`;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        {!inWideFrame && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back"
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            testID="tools-back"
          >
            <Icon name="arrow-left" size={20} color={colors.text} />
          </TouchableOpacity>
        )}
        {!inWideFrame && <Text style={styles.headerTitle} accessibilityRole="header">{conv ? 'Tools for this chat' : 'Default tools'}</Text>}
        <View style={styles.headerFill} />
        <ConnectButton />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Agent activity" onPress={() => navigation.navigate('AgentActivity')}
          style={styles.headerActivity} testID="tools-activity">
          <Icon name="activity" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.container} contentContainerStyle={[styles.contentContainer, wide.column]}>
        

        <View style={styles.scopeNote} testID="tools-scope">
          <Text style={styles.toolDescription}>
            {!conv ? 'New chats start with these tools, unless their agent has its own (Agents -> edit -> Tools).'
              : source === 'chat' ? 'This chat has its own tools. Other chats are not changed.'
                : `Using ${source === 'agent' ? String(agentName ?? 'the agent').concat('\'s default tools') : 'the default tools'}. Changing one here changes this chat only.`}
          </Text>
          {source === 'chat' && (
            <TouchableOpacity style={styles.linkHint} onPress={() => resetChatTools(conv!.id)} testID="tools-reset" accessibilityRole="button" accessibilityLabel={resetToolsLabel}>
              <Text style={styles.scopeReset}>{resetToolsLabel}</Text>
            </TouchableOpacity>
          )}
        </View>

        <KillSwitchRow styles={styles} />

        <SafeModeRow styles={styles} colors={colors} on={safeMode} onChange={(v) => updateSettings({ safeMode: v })} />
        {!safeMode && (
        <View testID="tool-groups" style={styles.scopeNote}>
          <Text style={styles.toolName}>Permissions in one tap</Text>
          <Text style={styles.toolDescription}>
            Turn on what this {conv ? 'chat' : 'app'} may use. Atlantis only gives the model the tools a message could need, so you can leave many on.
            {conv && !conv.projectId ? ' Study, maths and project-document tools are used inside projects only.' : ''}
          </Text>
          {visibleGroups.map(g => {
            const on = g.readyTools.length > 0 && groupIsOn(g.readyTools, enabledTools);
            return (
              <View key={g.id} style={styles.toolRow} testID={`tool-group-${g.id}`}>
                <View style={styles.toolInfo}>
                  <Text style={styles.toolName}>{g.label}</Text>
                  <Text style={styles.toolDescription}>{g.id === 'calendar' && currentTarget() !== 'android' ? 'Add calendar events as a file to import (asks first)' : TOOL_GROUPS.find(group => group.id === g.id)?.hint ?? ''}</Text>
                  <KeyNotes requirements={g.blockedKeys} colors={colors} styles={styles} testID={`tool-group-key-${g.id}`} />
                </View>
                <Switch accessibilityLabel={`Use the ${g.label} tools`} testID={`tool-group-switch-${g.id}`} value={on} disabled={g.readyTools.length === 0} onValueChange={(v) => toggleGroup(g.tools, v)}
                  trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={on ? colors.primary : colors.textMuted} />
              </View>
            );
          })}
          <View style={styles.toolRow} testID="tool-group-all">
            <View style={styles.toolInfo}>
              <Text style={styles.toolName}>Everything above</Text>
              <KeyNotes requirements={blockedGroupKeys} colors={colors} styles={styles} testID="tool-all-key" />
            </View>
            <Switch accessibilityLabel="Everything above" testID="tool-group-all-switch" value={readyGroupTools.length > 0 && groupIsOn(readyGroupTools, enabledTools)} disabled={readyGroupTools.length === 0} onValueChange={(v) => toggleGroup(allGroupTools, v)}
              trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={groupIsOn(readyGroupTools, enabledTools) ? colors.primary : colors.textMuted} />
          </View>
        </View>
        )}

        {!safeMode && !conv && (
          <>
            <WebSearchSettings />
            <ReadinessChecksCard />
          </>
        )}


        {conv && isCodingChatId(conv.id) && <RunApprovalSwitch chatId={conv.id} />}
        {conv && <ChatApprovalSwitch chatId={conv.id} tools={shownTools.filter((tool) => enabledTools.includes(tool.id))} allowed={allowedHere} />}
        <IndividualToolDisclosure safeMode={safeMode} open={showIndividualTools} tools={shownTools} enabled={enabledTools} keyState={keyState} styles={styles} colors={colors}
          onToggleOpen={() => setShowIndividualTools((open) => !open)} onToggleTool={handleToggleTool} />
        <TouchableOpacity onPress={() => navigation.navigate('McpServers')} style={[styles.hint, styles.linkHint]} testID="tools-mcp" accessibilityRole="button" accessibilityLabel="MCP tool servers: connect tools from other apps">
          <Text style={styles.scopeReset}>MCP tool servers: connect tools from other apps (each call asks first)</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.navigate('ToolAudit')} style={[styles.hint, styles.linkHint]} testID="tools-audit" accessibilityRole="button" accessibilityLabel={"Tool audit: every tool call on this phone"} >
          <Text style={styles.scopeReset}>Tool audit: every tool call on this phone</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>
          Each message is sent with only the tools it could use, so more switches on does not slow replies.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: {
    marginRight: SPACING.xs,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  headerFill: { flex: 1 },
  headerActivity: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  headerTitle: {
    ...TYPOGRAPHY.h2,
    color: colors.text,
    flex: 1,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  individualTools: { minHeight: 48, justifyContent: 'center' as const, paddingVertical: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border, gap: SPACING.xs },
  keyBox: { marginTop: SPACING.xs, gap: SPACING.xs },
  keyItem: { gap: 2 },
  keyNeeded: { ...TYPOGRAPHY.meta, color: colors.error },
  keyLink: { flexDirection: 'row' as const, alignItems: 'center' as const, alignSelf: 'flex-start' as const, gap: 6, minHeight: 48, paddingRight: SPACING.sm },
  keyLinkText: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  toolRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    minHeight: 48,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  toolIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: 12,
  },
  toolInfo: {
    flex: 1,
    marginRight: 12,
  },
  toolNameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  toolName: {
    ...TYPOGRAPHY.body,
    fontSize: FONT_SIZE.bodyLarge,
    fontWeight: '400' as const,
    color: colors.text,
  },
  networkIcon: {
    marginLeft: 6,
  },
  toolDescription: {
    ...TYPOGRAPHY.bodySmall,
    fontSize: FONT_SIZE.small,
    width: '100%' as const,
    color: colors.textMuted,
    marginTop: 2,
  },
  scopeNote: { marginBottom: SPACING.md, gap: SPACING.xs },
  sectionHeading: { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.lg, marginBottom: SPACING.xs, textTransform: 'uppercase' as const },
  killButton: {
    minHeight: 48,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderWidth: 1,
    borderColor: colors.error,
    marginLeft: SPACING.sm,
  },
  killButtonText: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  scopeReset: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  linkHint: { minHeight: 48, justifyContent: 'center' as const },
  hint: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    marginTop: SPACING.lg,
    textAlign: 'center' as const,
  },
});
