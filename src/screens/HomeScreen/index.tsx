import React from 'react';
import { useWideLayout } from '../../hooks/useWideLayout';
import { TileGrid } from '../../components/TileGrid';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, CustomAlert, hideAlert } from '../../components';
import { AnimatedEntry } from '../../components/AnimatedEntry';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { BackupReminderCard } from '../../components/BackupReminderCard';
import { ReviewDueCard } from '../../components/ReviewDueCard';
import { ContinueCard } from './components/ContinueCard';
import { HomeShortcutsCard } from './HomeShortcutsCard';
import { OnboardingSheet } from '../../components/onboarding/OnboardingSheet';
import { FirstRunChecklist } from '../../components/firstRun/FirstRunChecklist';
import type { FirstRunStepId } from '../../services/firstRun/firstRunSteps';
import { PulsatingIcon } from '../../components/onboarding/PulsatingIcon';
import { useOnboardingSheet } from '../../components/onboarding/useOnboardingSheet';
import { useFocusTrigger } from '../../hooks/useFocusTrigger';
import { AttachStep } from 'react-native-spotlight-tour';
import Icon from 'react-native-vector-icons/Feather';
import { useThemedStyles, useTheme } from '../../theme';
import { createStyles } from './styles';
import { HomePinnedSection, HomeFavoritesSection, HomeArtifactsSection } from './HomeLaunchpadSections';
import { HomeToolTiles } from './HomeToolTiles';
import { useHomeScreen, HomeScreenNavigationProp } from './hooks/useHomeScreen';
import { useHomeScreenSpotlight } from './hooks/useHomeScreenSpotlight';
import { RecentConversations } from './components/RecentConversations';
import { ModelPickerSheet } from './components/ModelPickerSheet';
import { LoadingOverlay } from './components/LoadingOverlay';
import { ModelsSummaryRow } from '../../components/models/ModelsSummaryRow';
import { ModelsManagerSheet, ModelRowType } from '../../components/models/ModelsManagerSheet';
import { WhisperPickerSheet } from '../../components/models/WhisperPickerSheet';
import { VoiceModelsSheet } from '../../components/models/VoiceModelsSheet';
import { useWhisperStore } from '../../stores/whisperStore';
import { useAppStore } from '../../stores/appStore';
import { ShellyIntroCard } from '../../assistant/ShellyIntroCard';
import { WHISPER_MODELS } from '../../services';
import { useVoiceSummary } from '../../atlasVoice/voiceSummary';
import { agentModeSummary } from '../../assistant/agentModeCopy';
import { startAgentChat } from '../../chats/startAgentChat';
import { startCodingChat } from '../../chats/startCodingChat';
import { AppTopHeader } from '../../components/AppTopHeader';
import { FloatingAddButton } from '../../components/FloatingAddButton';
import { AppSheet } from '../../components/AppSheet';
import { PhoneActionList } from '../../phone/PhoneActionSheet';
import { HomeAgentsSection, HomeCustomizePanel, HomeProjectsSection, HomeTasksSection, HomeToolsSection } from './HomeSections';
import { arrangeHomeSections, useHomeLayout, type HomeSectionId } from './homeSections';
import { useShellNav } from '../../design/useShellNav';
import { tabTopEdges } from '../../phone/tabTopEdges';

type HomeScreenProps = {
  navigation: HomeScreenNavigationProp;
};

// AttachStep wraps children in a View that otherwise shrinks to content width;
// stretch it so the Models summary row fills the column like the other cards.
const stretchStyle = { alignSelf: 'stretch' as const };


export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const focusTrigger = useFocusTrigger();
  const { colors } = useTheme();
  const shell = useShellNav();
  const wide = useWideLayout(1180);
  const styles = useThemedStyles(createStyles);
  const { sheetVisible, openSheet, closeSheet, showIcon } = useOnboardingSheet();
  const shellyIntroDismissed = useAppStore((s) => s.shellyIntroDismissed);
  const dismissShellyIntro = useAppStore((s) => s.dismissShellyIntro);

  const {
    pickerType,
    setPickerType,
    loadingState,
    isEjecting,
    alertState,
    setAlertState,
    memoryInfo,
    downloadedModels,
    activeModelId,
    downloadedImageModels,
    activeImageModelId,
    generatedImages,
    conversations,
    activeTextModel,
    activeImageModel,
    recentConversations,
    // Remote model state
    remoteTextModels,
    remoteImageModels,
    activeRemoteTextModelId,
    activeRemoteImageModelId,
    handleSelectTextModel,
    handleUnloadTextModel,
    handleSelectImageModel,
    handleUnloadImageModel,
    // Remote model handlers
    handleSelectRemoteTextModel,
    handleUnloadRemoteTextModel,
    handleSelectRemoteImageModel,
    handleUnloadRemoteImageModel,
    handleEjectAll,
    startNewChat,
    continueChat,
  } = useHomeScreen(navigation);

  const { handleStepPress } = useHomeScreenSpotlight({
    navigation,
    closeSheet,
    activeImageModelId,
    downloadedImageModelsCount: downloadedImageModels.length,
  });

  // First-run steps open the screen that does the work; Settings holds backup and pairing.
  const handleFirstRunStep = React.useCallback((id: FirstRunStepId) => {
    if (id === 'pickModel') navigation.navigate('ModelsTab', { initialTab: 'text' });
    else if (id === 'addProject') navigation.navigate('ProjectsTab');
    else navigation.navigate('SettingsTab');
  }, [navigation]);

  // ── Collapsed Models control ──────────────────────────────────────────────
  const [modelsManagerOpen, setModelsManagerOpen] = React.useState(false);
  const [customizing, setCustomizing] = React.useState(false);
  const homeLayout = useHomeLayout((s) => s.layout);
  const homeSections = React.useMemo(() => arrangeHomeSections(homeLayout), [homeLayout]);
  // Action queued by the manager (open a picker, or eject) — run only after the
  // manager sheet has fully closed, so we never present a second modal while
  // this one is mid-dismiss (that wedges iOS's modal system). Run from onClosed.
  const pendingAfterCloseRef = React.useRef<(() => void) | null>(null);
  const [whisperOpen, setWhisperOpen] = React.useState(false);
  const [voiceOpen, setVoiceOpen] = React.useState(false);
  const whisperModelId = useWhisperStore((s) => s.downloadedModelId);
  const whisperPresentCount = useWhisperStore((s) => s.presentModelIds?.length ?? 0);
  const voiceInfo = useVoiceSummary();
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);

  const modelLabels: Record<ModelRowType, string> = {
    text: activeTextModel?.name ?? '—',
    image: activeImageModel?.name ?? '—',
    voice: voiceInfo.label,
    speech: WHISPER_MODELS.find((m) => m.id === whisperModelId)?.name ?? '—',
  };

  // Downloaded-model counts shown in the Models card (replaces the old stats row).
  const modelCounts: Partial<Record<ModelRowType, number>> = {
    text: downloadedModels.length,
    image: downloadedImageModels.length,
    speech: whisperPresentCount,
    voice: voiceInfo.count,
  };

  const openWith = (start: () => string | null) => {
    const id = start();
    if (id) navigation.navigate('Chat', { conversationId: id }); else setPickerType('text');
  };
  const openAgentChat = () => openWith(startAgentChat);
  const quickAddActions = [
    { id: 'new-chat', label: 'New chat', icon: 'message-circle', hint: 'Talk with Shelly', onPress: startNewChat },
    { id: 'agent-mode', label: 'Agent mode', icon: 'cpu', hint: agentModeSummary(), onPress: openAgentChat },
    { id: 'coding-chat', label: 'Coding chat', icon: 'code', hint: 'A chat where every message is a coding task', onPress: () => openWith(startCodingChat) },
    { id: 'new-project', label: 'New project', icon: 'folder', hint: 'Group related chats with shared files and rules', onPress: () => navigation.navigate('ProjectEdit', {}) },
    { id: 'look-up', label: 'Look up on screen', icon: 'crop', hint: 'Share a screenshot and circle what you want to know', onPress: () => (navigation as any).navigate('LookUp') },
  ];

  // Stash an action and close the manager; the action runs from the manager's
  // onClosed once it has fully dismissed — so opening a picker or the eject
  // confirmation never collides with the manager's own dismissal.
  const closeManagerThen = (action: () => void) => {
    pendingAfterCloseRef.current = action;
    setModelsManagerOpen(false);
  };

  const openModelRow = (type: ModelRowType) => {
    closeManagerThen(() => {
      if (type === 'text') setPickerType('text');
      else if (type === 'image') setPickerType('image');
      else if (type === 'speech') setWhisperOpen(true);
      else setVoiceOpen(true);
    });
  };

  const runPendingAfterClose = () => {
    const action = pendingAfterCloseRef.current;
    pendingAfterCloseRef.current = null;
    action?.();
  };

  const galleryCard = (
    <AnimatedPressable style={styles.galleryCard} onPress={() => navigation.navigate('Gallery')} hapticType="selection" testID="home-gallery">
      <Icon name="grid" size={18} color={colors.primary} />
      <View style={styles.galleryCardInfo}>
        <Text style={styles.galleryCardTitle}>Image Gallery</Text>
        <Text style={styles.galleryCardMeta}>
          {generatedImages.length} {generatedImages.length === 1 ? 'image' : 'images'}
        </Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.textMuted} />
    </AnimatedPressable>
  );
  const toolRow = ([screen, icon, title, meta, testID]: [string, string, string, string, string]) => (
    <AnimatedPressable key={testID} style={styles.galleryCard} onPress={() => navigation.navigate(screen as any)} hapticType="selection" testID={testID}>
      <Icon name={icon} size={18} color={colors.primary} />
      <View style={styles.galleryCardInfo}>
        <Text style={styles.galleryCardTitle}>{title}</Text>
        <Text style={styles.galleryCardMeta}>{meta}</Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.textMuted} />
    </AnimatedPressable>
  );

  const renderSection = (id: HomeSectionId): React.ReactNode => {
    switch (id) {
      case 'models': return (
        <AnimatedEntry index={0} staggerMs={50} trigger={focusTrigger}>
          {/* Collapsed Models summary - tap to open the manager sheet. Both the text (1) and image (13) tour steps anchor here. */}
          <AttachStep index={1} style={stretchStyle}>
            <AttachStep index={13} style={stretchStyle}>
              <ModelsSummaryRow labels={modelLabels} counts={modelCounts} isLoading={loadingState.isLoading} onPress={() => setModelsManagerOpen(true)} />
            </AttachStep>
          </AttachStep>
        </AnimatedEntry>
      );
      case 'chats': return recentConversations.length > 0 ? (
        <AnimatedEntry index={2} staggerMs={50} trigger={focusTrigger}>
          <RecentConversations conversations={recentConversations} totalCount={conversations.length} focusTrigger={focusTrigger}
            onContinueChat={continueChat} onSeeAll={() => navigation.navigate('ChatsTab')} />
        </AnimatedEntry>
      ) : null;
      case 'continue': return <ContinueCard navigation={navigation} />;
      case 'projects': return <HomeProjectsSection navigation={navigation as any} />;
      case 'agents': return <HomeAgentsSection navigation={navigation as any} />;
      case 'tasks': return <HomeTasksSection navigation={navigation as any} />;
      case 'pinned': return <HomePinnedSection navigation={navigation as any} />;
      case 'favorites': return <HomeFavoritesSection navigation={navigation as any} />;
      case 'artifacts': return <HomeArtifactsSection navigation={navigation as any} />;
      case 'shortcuts': return <>{galleryCard}<HomeShortcutsCard navigation={navigation} /></>;
      case 'reminders': return (
        <>
          <ReviewDueCard onOpen={(projectId) => navigation.navigate('Study', { projectId })} />
          <BackupReminderCard onOpenSettings={() => navigation.navigate('SettingsTab')} />
        </>
      );
      case 'tools': return (
        <HomeToolsSection>
          {toolRow(['MusicStudio', 'music', 'Music Studio', 'Pick a style and a small band plays an original tune', 'home-music-studio'])}
          {toolRow(['Recorder', 'mic', 'Recorder', 'Record a conversation, get a transcript with speakers', 'home-recorder'])}
          {toolRow(['Language', 'book', 'Learn a language', 'Lessons, games, stories and practice calls', 'home-language'])}
          {toolRow(['Topics', 'compass', 'Learn a topic', 'Accounting, coding, history: a board designed for it', 'home-topics'])}
          <HomeToolTiles />
        </HomeToolsSection>
      );
      default: return null;
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={tabTopEdges(shell.kind)}>
      <View testID="home-screen" style={styles.scrollView}>
        <ScrollView style={styles.scrollView} contentContainerStyle={[styles.content, wide.column]}>
          <AppTopHeader
            testID="home-top-header"
            actions={<>
              {showIcon && <PulsatingIcon onPress={openSheet} />}
              <AnimatedPressable onPress={() => navigation.navigate('Search')} hapticType="selection" testID="home-search"
                accessibilityRole="button" accessibilityLabel="Search chats, settings, models and projects" style={styles.headerButton}>
                <Icon name="search" size={20} color={colors.text} />
              </AnimatedPressable>
              <AnimatedPressable onPress={() => setCustomizing((v) => !v)} hapticType="selection" testID="home-customize-button"
                accessibilityRole="button" accessibilityLabel="Customize Home" style={styles.headerButton}>
                <Icon name="sliders" size={20} color={customizing ? colors.primary : colors.text} />
              </AnimatedPressable>
            </>}
          />

          {customizing && <HomeCustomizePanel onDone={() => setCustomizing(false)} />}

          <FirstRunChecklist onStepPress={handleFirstRunStep} />

          {!shellyIntroDismissed && (
            <ShellyIntroCard onDismiss={dismissShellyIntro} onOpenHelp={() => navigation.navigate('Help')} />
          )}

          {/* Starting a conversation is always first; the sections below follow the person's order (Customize). */}
          {
            (activeTextModel || activeImageModelId) ? (
              <Button
                title="New Chat"
                onPress={startNewChat}
                style={styles.newChatButton}
                testID="new-chat-button"
              />
            ) : (
              <Card style={styles.setupCard} testID="setup-card">
                <Text style={styles.setupText}>
                  {downloadedModels.length > 0 || remoteTextModels.length > 0
                    ? 'Select a text or image model to start'
                    : 'Add a remote server or download a model to start chatting'}
                </Text>
                <View style={styles.setupActions}>
                  <Button
                    title="Add Remote Server"
                    variant="outline"
                    size="small"
                    onPress={() => navigation.navigate('RemoteServers')}
                    testID="add-server-button"
                  />
                  <Button
                    title={downloadedModels.length > 0 || remoteTextModels.length > 0 ? 'Select Model' : 'Browse Models'}
                    variant="outline"
                    size="small"
                    onPress={() => downloadedModels.length > 0 || remoteTextModels.length > 0 ? setPickerType('text') : navigation.navigate('ModelsTab', { initialTab: 'text' })}
                    testID="browse-models-button"
                  />
                </View>
              </Card>
            )
          }

          <AnimatedPressable onPress={openAgentChat} hapticType="selection" testID="home-agent-mode" accessibilityRole="button"
            accessibilityLabel={`Agent mode. ${agentModeSummary()}`} style={styles.agentModeCard}>
            <View style={styles.agentModeIcon}>
              <Icon name="cpu" size={20} color={colors.primary} />
            </View>
            <View style={styles.agentModeBody}>
              <Text style={styles.agentModeTitle}>Agent mode</Text>
              <Text style={styles.agentModeText}>{agentModeSummary()}</Text>
            </View>
            <Icon name="chevron-right" size={20} color={colors.textMuted} />
          </AnimatedPressable>

          <TileGrid wide={wide.isWide}>
          {homeSections.map((id) => <React.Fragment key={id}>{renderSection(id)}</React.Fragment>)}
          </TileGrid>
        </ScrollView >
      </View >

      {/* Model Picker Sheet */}
      < ModelPickerSheet
        pickerType={pickerType}
        loadingState={loadingState}
        downloadedModels={downloadedModels}
        downloadedImageModels={downloadedImageModels}
        activeModelId={activeModelId}
        activeImageModelId={activeImageModelId}
        memoryInfo={memoryInfo}
        remoteTextModels={remoteTextModels}
        remoteImageModels={remoteImageModels}
        activeRemoteTextModelId={activeRemoteTextModelId}
        activeRemoteImageModelId={activeRemoteImageModelId}
        onClose={() => setPickerType(null)}
        onSelectTextModel={handleSelectTextModel}
        onUnloadTextModel={handleUnloadTextModel}
        onSelectImageModel={handleSelectImageModel}
        onUnloadImageModel={handleUnloadImageModel}
        onSelectRemoteTextModel={handleSelectRemoteTextModel}
        onUnloadRemoteTextModel={handleUnloadRemoteTextModel}
        onSelectRemoteImageModel={handleSelectRemoteImageModel}
        onUnloadRemoteImageModel={handleUnloadRemoteImageModel}
        onBrowseModels={(tab) => {
          setPickerType(null);
          navigation.navigate('ModelsTab', { initialTab: tab });
        }}
        onAddServer={() => navigation.navigate('RemoteServers')}
      />

      {/* Collapsed Models control: manager sheet + per-type pickers */}
      <ModelsManagerSheet
        visible={modelsManagerOpen}
        onClose={() => setModelsManagerOpen(false)}
        onClosed={runPendingAfterClose}
        labels={modelLabels}
        remote={{ text: !!activeRemoteTextModelId, image: !!activeRemoteImageModelId }}
        loadingState={loadingState}
        isEjecting={isEjecting}
        hasActiveModel={!!(activeModelId || activeImageModelId || activeRemoteTextModelId || activeRemoteImageModelId)}
        onOpenRow={openModelRow}
        onEject={() => closeManagerThen(handleEjectAll)}
      />
      <WhisperPickerSheet visible={whisperOpen} onClose={() => setWhisperOpen(false)} />
      <VoiceModelsSheet visible={voiceOpen} onClose={() => setVoiceOpen(false)} />

      {/* Full-screen model-loading overlay (animated progress + rotating tips). */}
      <LoadingOverlay loadingState={loadingState} />

      {/* Custom Alert Modal */}
      <CustomAlert
        visible={alertState.visible}
        title={alertState.title}
        message={alertState.message}
        buttons={alertState.buttons}
        onClose={() => setAlertState(hideAlert())}
      />

      <OnboardingSheet
        visible={sheetVisible}
        onClose={closeSheet}
        onStepPress={handleStepPress}
      />

      <FloatingAddButton onPress={() => setQuickAddOpen(true)} label="Add something new" testID="home-add-fab" />
      <AppSheet visible={quickAddOpen} onClose={() => setQuickAddOpen(false)} enableDynamicSizing title="Add">
        <PhoneActionList actions={quickAddActions} onDone={() => setQuickAddOpen(false)} />
      </AppSheet>
    </SafeAreaView >
  );
};
