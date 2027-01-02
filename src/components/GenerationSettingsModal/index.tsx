import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AppSheet } from '../AppSheet';
import { useTheme, useThemedStyles } from '../../theme';
import { useAppStore } from '../../stores';
import { llmService } from '../../services';
import { createStyles } from './styles';
import { ConversationActionsSection } from './ConversationActionsSection';
import { AgentChip } from '../AgentChip';
import { agentModeSummary } from '../../assistant/agentModeCopy';
import { useChatStore } from '../../stores/chatStore';
import { useToolApprovals } from '../../services/tools/toolApprovals';
import { ChatContextSection } from './ChatContextSection';
import { ResponseModePicker } from './ResponseModePicker';
import { ImageGenerationSection } from './ImageGenerationSection';
import { TextGenerationSection } from './TextGenerationSection';
import { ResearchSettingsSection, type ResearchDepth } from './ResearchSettingsSection';
import { getSlot, SLOTS } from '../../bootstrap/slotRegistry';
import { SWEET_SPOT_SIZE, DEFAULT_IMAGE_GUIDANCE, DEFAULT_IMAGE_STEPS } from '../../utils/imageGenAdvice';
import { FONT_SIZE } from '../../constants';

const chatRowStyles = StyleSheet.create({
  agentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, gap: 12 },
  modelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowTitle: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  agentModeRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingVertical: 12, gap: 12 },
  agentModeText: { flex: 1 },
  agentModeHint: { fontSize: FONT_SIZE.small, marginTop: 2 },
});

/** One switch for a coding chat's run permission, so the person can take it back. Hidden in other chats. */
const CodingRunApprovalRow: React.FC<{ chatId: string }> = ({ chatId }) => {
  const { colors } = useTheme();
  const isCodingChat = useChatStore((s) => {
    const c = s.conversations.find((x: { id: string }) => x.id === chatId);
    return !!c && (c.kind === 'coding' || c.agentId === 'coder');
  });
  const runAllowed = useToolApprovals((s) => !!(s.runGranted ?? {})[chatId]);
  if (!isCodingChat) return null;
  return (
    <View style={chatRowStyles.agentModeRow} testID="chat-run-approval-row">
      <View style={chatRowStyles.agentModeText}>
        <Text style={[chatRowStyles.rowTitle, { color: colors.text }]}>Allow code runs in this chat</Text>
        <Text style={[chatRowStyles.agentModeHint, { color: colors.textMuted }]}>
          The Coder builds, edits files, runs code, tests and commands without asking. Sending, GitHub changes and token MCP servers still ask. Turn this off to take the permission back.
        </Text>
      </View>
      <Switch accessibilityLabel="Allow code runs in this chat"
        value={runAllowed}
        onValueChange={(on) => {
          const store = useToolApprovals.getState();
          if (on) store.grantRun(chatId); else store.revokeRun(chatId);
        }}
        testID="chat-run-approval-switch"
        trackColor={{ false: colors.border, true: `${colors.primary}80` }}
        thumbColor={runAllowed ? colors.primary : colors.textMuted}
      />
    </View>
  );
};

const DEFAULT_SETTINGS = {
  temperature: 0.7,
  maxTokens: 1024,
  topP: 0.9,
  repeatPenalty: 1.1,
  contextLength: 4096,
  nThreads: 0,
  nBatch: 512,
  // Reset the image params too, from the same single source the pipeline honors — a
  // reset previously left a custom image size/guidance untouched (Q12).
  imageWidth: SWEET_SPOT_SIZE,
  imageHeight: SWEET_SPOT_SIZE,
  imageGuidanceScale: DEFAULT_IMAGE_GUIDANCE,
  imageSteps: DEFAULT_IMAGE_STEPS,
};

interface GenerationSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenProject?: () => void;
  onOpenModels?: () => void;
  activeConversationId?: string | null;
  onOpenGallery?: () => void;
  onDeleteConversation?: () => void;
  onOpenTTSSettings?: () => void;
  researchMode?: boolean;
  onResearchModeChange?: (enabled: boolean) => void;
  researchDepth?: ResearchDepth;
  onResearchDepthChange?: (depth: ResearchDepth) => void;
  researchBusy?: boolean;
  researchStatus?: string | null;
  /** Agent mode: the assistant may use websites and web tools (and on Windows the computer too), step by step. */
  agentMode?: boolean;
  onAgentModeChange?: (enabled: boolean) => void;
  conversationImageCount?: number;
  activeProjectName?: string | null;
  isRemote?: boolean;
}

export const GenerationSettingsModal: React.FC<GenerationSettingsModalProps> = ({
  visible,
  onClose,
  onOpenProject,
  onOpenModels,
  activeConversationId,
  onOpenGallery,
  onDeleteConversation,
  onOpenTTSSettings,
  researchMode = false,
  onResearchModeChange,
  researchDepth = 'deep',
  onResearchDepthChange,
  researchBusy = false,
  researchStatus,
  agentMode = false,
  onAgentModeChange,
  conversationImageCount = 0,
  activeProjectName,
  isRemote,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { settings, updateSettings } = useAppStore();

  const [performanceStats, setPerformanceStats] = useState(llmService.getPerformanceStats());
  const [imageSettingsOpen, setImageSettingsOpen] = useState(false);
  const [textSettingsOpen, setTextSettingsOpen] = useState(false);
  const [ttsSettingsOpen, setTtsSettingsOpen] = useState(false);
  // TTS settings come from the voice feature via a slot. Without it there is no TTS section.
  const TtsSection = getSlot(SLOTS.generationSettingsTts);

  useEffect(() => {
    if (visible) {
      setPerformanceStats(llmService.getPerformanceStats());
    }
  }, [visible]);

  const handleResetDefaults = () => {
    updateSettings(DEFAULT_SETTINGS);
  };

  const hasConversationActions = !!(onOpenProject || onOpenGallery || onDeleteConversation);

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      snapPoints={['50%', '90%']}
      title="Chat Settings"
    >
      {settings.showGenerationDetails && performanceStats.lastTokensPerSecond > 0 && (
        <View style={styles.statsBar}>
          <Text style={styles.statsLabel}>Last Generation:</Text>
          <Text style={styles.statsValue}>
            {performanceStats.lastTokensPerSecond.toFixed(1)} tok/s
          </Text>
          <Text style={styles.statsSeparator}>•</Text>
          <Text style={styles.statsValue}>
            {performanceStats.lastTokenCount} tokens
          </Text>
          <Text style={styles.statsSeparator}>•</Text>
          <Text style={styles.statsValue}>
            {performanceStats.lastGenerationTime.toFixed(1)}s
          </Text>
        </View>
      )}

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={chatRowStyles.agentRow}>
          <Text style={[chatRowStyles.rowTitle, { color: colors.text }]}>Agent</Text>
          <AgentChip onSelect={(id) => { if (activeConversationId) useChatStore.getState().setConversationAgent(activeConversationId, id); }} colors={colors} styles={{ headerProjectRow: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }, headerSubtitle: { fontSize: FONT_SIZE.body } }} />
        </View>
        {onOpenModels && (
          <TouchableOpacity onPress={onOpenModels} accessibilityRole="button" accessibilityLabel="Change model" style={chatRowStyles.modelRow} testID="chat-settings-change-model">
            <Text style={[chatRowStyles.rowTitle, { color: colors.text }]}>Models</Text>
            <Icon name="chevron-right" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        {onResearchModeChange && onResearchDepthChange && (
          <ResearchSettingsSection
            enabled={researchMode}
            onEnabledChange={onResearchModeChange}
            depth={researchDepth}
            onDepthChange={onResearchDepthChange}
            busy={researchBusy}
            status={researchStatus}
          />
        )}
        {onAgentModeChange && (
          <View style={chatRowStyles.agentModeRow} testID="agent-mode-row">
            <View style={chatRowStyles.agentModeText}>
              <Text style={[chatRowStyles.rowTitle, { color: colors.text }]}>Agent mode</Text>
              <Text style={[chatRowStyles.agentModeHint, { color: colors.textMuted }]}>
                {agentModeSummary()}
              </Text>
            </View>
            <Switch accessibilityLabel="Agent mode"
              value={!!agentMode}
              onValueChange={onAgentModeChange}
              testID="agent-mode-switch"
              trackColor={{ false: colors.border, true: `${colors.primary}80` }}
              thumbColor={agentMode ? colors.primary : colors.textMuted}
            />
          </View>
        )}
        {activeConversationId && <CodingRunApprovalRow chatId={activeConversationId} />}
        <ConversationActionsSection
          onClose={onClose}
          onOpenProject={onOpenProject}
          onOpenGallery={onOpenGallery}
          onDeleteConversation={onDeleteConversation}
          conversationImageCount={conversationImageCount}
          activeProjectName={activeProjectName}
        />
        <ChatContextSection />

        {/* IMAGE GENERATION SETTINGS */}
        <TouchableOpacity
          style={[
            styles.accordionHeader,
            !hasConversationActions && styles.accordionHeaderNoMargin,
          ]}
          onPress={() => setImageSettingsOpen(!imageSettingsOpen)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Image generation settings"
          accessibilityState={{ expanded: imageSettingsOpen }}
          testID="image-settings-toggle"
        >
          <Text style={styles.accordionTitle}>IMAGE GENERATION</Text>
          <Icon
            name={imageSettingsOpen ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textMuted}
          />
        </TouchableOpacity>
        {imageSettingsOpen && <ImageGenerationSection />}

        {/* TEXT GENERATION SETTINGS */}
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => setTextSettingsOpen(!textSettingsOpen)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Text generation settings"
          accessibilityState={{ expanded: textSettingsOpen }}
          testID="text-settings-toggle"
        >
          <Text style={styles.accordionTitle}>TEXT GENERATION</Text>
          <Icon
            name={textSettingsOpen ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textMuted}
          />
        </TouchableOpacity>
        {textSettingsOpen && (
          <>
            {isRemote && (
              <View style={styles.remoteNotice}>
                <Icon name="info" size={13} color={colors.textMuted} />
                <Text style={styles.remoteNoticeText}>
                  These settings only apply to local models and won't affect the current remote session.
                </Text>
              </View>
            )}
            <ResponseModePicker />
            <TextGenerationSection />
          </>
        )}

        {/* TTS SETTINGS (voice feature) */}
        {TtsSection && (
          <>
            <TouchableOpacity
              style={styles.accordionHeader}
              onPress={() => setTtsSettingsOpen(!ttsSettingsOpen)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Text to speech settings"
              accessibilityState={{ expanded: ttsSettingsOpen }}
              testID="tts-settings-toggle"
            >
              <Text style={styles.accordionTitle}>TEXT TO SPEECH</Text>
              <Icon
                name={ttsSettingsOpen ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textMuted}
              />
            </TouchableOpacity>
            {ttsSettingsOpen && (
              <TtsSection onNavigateToTTSSettings={onOpenTTSSettings} />
            )}
          </>
        )}

        <TouchableOpacity style={styles.resetButton} onPress={handleResetDefaults} accessibilityRole="button" accessibilityLabel="Reset chat settings to defaults" testID="chat-settings-reset">
          <Text style={styles.resetButtonText}>Reset to Defaults</Text>
        </TouchableOpacity>

        <View style={styles.bottomPadding} />
      </ScrollView>
    </AppSheet>
  );
};
