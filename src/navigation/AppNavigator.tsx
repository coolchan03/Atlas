import { screenErrorLayout } from '../components/ErrorBoundary';
import { readableContentStyle } from '../components/ReadableColumn';
import React, { useEffect, useMemo } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/Feather';
import { SpotlightTourProvider } from 'react-native-spotlight-tour';
import { useTheme, useThemedStyles } from '../theme';
import { sectionColor } from '../theme/appearance';
import type { ThemeColors, ThemeShadows } from '../theme';
import { triggerHaptic } from '../services/haptics';
import { useAppStore } from '../stores';
import { GlobalNewChatFab, useMainTabFab } from './GlobalNewChatFab';
import { createSpotlightSteps } from '../components/onboarding/spotlightConfig';
import {
  OnboardingScreen,
  ModelDownloadScreen,
  HomeScreen,
  ModelsScreen,
  SettingsScreen,
  ChatsListScreen,
  ProjectDetailScreen,
  ProjectEditScreen,
  AgentEditScreen,
  LearningScreen,
  EmergencyScreen,
  OfflineLibraryScreen,
  SurvivalManualScreen,
  PhrasesScreen,
  StudyScreen,
  PracticeScreen,
  PlannerScreen,
  RubricScreen,
  CompassScreen,
  MapsScreen,
  AtlasHubScreen,
  MyModelsScreen,
  ModelTestScreen,
  DailyBriefScreen,
  ProjectChatsScreen,
  DownloadManagerScreen,
  ModelSettingsScreen,
  DeviceInfoScreen,
  StorageSettingsScreen,
  SecuritySettingsScreen,
  AppearanceScreen,
  GalleryScreen,
  RemoteServersScreen,
  AboutScreen,
  ToolsScreen,
} from '../screens';
import { KnowledgeScreen } from '../knowledge/KnowledgeScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { ModelHubScreen } from '../settings/ModelHubScreen';
import { AssistantAccessScreen } from '../screens/AssistantAccessScreen';
import { BackgroundSettingsScreen } from '../screens/BackgroundSettingsScreen';
import { TranslatorScreen } from '../translator/TranslatorScreen';
import { RadioScreen } from '../radio/RadioScreen';
import { StormWatchScreen } from '../storm/StormWatchScreen';
import { TimeCapsuleScreen } from '../capsule/TimeCapsuleScreen';
import { FormulaScreen } from '../formulas/FormulaScreen'; import { StatisticsScreen } from '../screens/StatisticsScreen';
import { AskNotesScreen } from '../notes/AskNotesScreen';
import { TeachBackScreen } from '../teachback/TeachBackScreen';
import { RoundtableScreen } from '../roundtable/RoundtableScreen';
import { PhotoStudioScreen } from '../photo/PhotoStudioScreen';
import { OfflineFeedScreen } from '../offlineFeed/OfflineFeedScreen'; import { WidgetDesignerScreen } from '../widgets/WidgetDesignerScreen';
import { PeopleScreen } from '../crm/PeopleScreen';
import { CodingRulesScreen } from '../coding/CodingRulesScreen';
import { LearningPathScreen } from '../study/LearningPathScreen';
import { ResumeToolsScreen } from '../resume/ResumeToolsScreen';
import { WideNavLayout, HIDDEN_BAR } from './WideNavLayout';
import { currentTarget } from '../platform/featureSupport';
import { DesktopHomeScreen } from '../windowsHost/DesktopHomeScreen';
import { AccountingImportScreen } from '../accounting/AccountingImportScreen';
import { TrailScreen } from '../trail/TrailScreen';
import { CurrencyScreen } from '../currency/CurrencyScreen';
import { JournalScreen } from '../journal/JournalScreen';
import { TripScreen } from '../trip/TripScreen';
import { DocumentQAScreen } from '../docqa/DocumentQAScreen';
import { LongRunScreen } from '../longrun/LongRunScreen';
import { BriefingPaperScreen } from '../screens/BriefingPaperScreen';
import {
  RootStackParamList,
  MainTabParamList,
} from './types';
import { WorkspaceScreen } from '../screens/WorkspaceScreen';
import { QuickHomeScreen } from '../screens/HomeScreen/QuickHome';
import { PresentationScreen } from '../screens/PresentationScreen';
import { MusicStudioScreen } from '../screens/MusicStudioScreen';
import { ScoreEditorScreen } from '../screens/ScoreEditorScreen';
import { ComposeScreen } from '../screens/ComposeScreen';
import { ReadAloudScreen } from '../screens/ReadAloudScreen';
import { VoiceLabScreen } from '../screens/VoiceLabScreen';
import { QualityChecklistScreen } from '../screens/QualityChecklistScreen';
import { SelfCheckScreen } from '../screens/SelfCheckScreen';
import { DrugReferenceScreen } from '../screens/DrugReferenceScreen';
import { BrowserScreen } from '../screens/BrowserScreen';
import { AgentActivityScreen } from '../screens/AgentActivityScreen';
import { LearningReliabilityScreen } from '../screens/LearningReliabilityScreen';
import { LearningListScreen } from '../screens/LearningListScreen';
import { WorkflowsScreen } from '../workflows/WorkflowsScreen';
import { TeamsScreen } from '../screens/TeamsScreen';
import { TeamDetailScreen } from '../screens/TeamDetailScreen';
import { SensorsScreen } from '../sensors/SensorsScreen';
import { CallSetupScreen } from '../screens/CallSetupScreen';
import { CpaExamScreen, CpaPrepScreen } from '../cpa/CpaScreens';
import { useRegisteredScreens } from './screenRegistry'; import { tabScreenId } from '../windowsHost/tabScreens'; // Windows: one screen per tab
import { NAV_ITEMS, TAB_LONG_PRESS, resolveShellNav, type NavItemId } from '../utils/navBar';
import { guardTabPress, useNavigationAvailability } from './navigateGuarded';
import { useShellNav } from '../design/useShellNav';
import { AppReducedMotion } from '../design/AppReducedMotion'; // the motion choice for every reanimated animation
import { BESIDE, TabletChatRoute } from '../tablet/besideRoutes'; // on tablets and foldables, a pane beside the chat and the work screens
import { useMotionReduced } from '../design/motion';
import { MoreScreen, AgentsScreen } from '../shell'; import { phoneTopBarOptions } from '../phone/phoneTopBar'; import { ToolsTabScreen } from '../phone/ToolsTabScreen';
import { openAppLink } from './appLinks';
import { RecorderScreen } from '../atlasRecorder/RecorderScreen';
import { RecordingDetailScreen } from '../atlasRecorder/RecordingDetailScreen';
import { LanguageScreen } from '../language/LanguageScreen';
import { VacationBasicsScreen } from '../language/VacationBasicsScreen';
import { LessonScreen } from '../language/LessonScreen';
import { ListeningScreen } from '../language/ListeningScreen';
import { CallScreen } from '../language/CallScreen';
import { CrosswordScreen } from '../language/CrosswordScreen';
import { SearchScreen } from '../search/SearchScreen';
import { SkillsScreen } from '../skills/SkillsScreen';
import { OutreachScreen } from '../outreach/OutreachScreen';
import { ScheduledTasksRoute } from '../tasks/TaskCenterScreen';
import { GitHubScreen } from '../screens/GitHubScreen';
import { ApprovalsScreen } from '../screens/ApprovalsScreen';
import { ToolAuditScreen } from '../screens/ToolAuditScreen';
import { AboutYouScreen } from '../screens/AboutYouScreen';
import { PinsScreen } from '../pins/PinsScreen';
import { TopicsScreen, TopicBoardScreen, TopicSquareScreen } from '../topics/TopicScreens';
import { VacationGameScreen } from '../vacation/VacationGameScreen';
import { ShareScreen } from '../share/ShareScreen';
import { WordSearchScreen } from '../language/WordSearchScreen';
import { WordBookScreen } from '../language/WordBookScreen';
import { NoiseMeterScreen } from '../screens/NoiseMeterScreen';
import { MetalDetectorScreen } from '../screens/MetalDetectorScreen';
import { PedometerScreen } from '../screens/PedometerScreen';
import { FieldGuidesScreen } from '../screens/FieldGuidesScreen';
import { FONT_SIZE } from '../constants';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
// Animated tab icon with scale spring on focus. Icons come from the bottom-bar registry.
const TAB_ICON_MAP: Record<string, string> = Object.fromEntries(NAV_ITEMS.map((i) => [i.route, i.icon]));

const TabBarIcon: React.FC<{ name: string; focused: boolean }> = ({ name, focused }) => {
  const { colors, isDark } = useTheme();
  const multi = useAppStore((st) => st.settings.appearance?.accent === 'multi' || st.settings.appearance?.layoutMode === 'colorful');
  const tabStyles = useThemedStyles(createTabBarStyles);
  const scale = useSharedValue(focused ? 1.1 : 1);

  useEffect(() => {
    scale.value = withSpring(focused ? 1.1 : 1, { damping: 15, stiffness: 150 });
  }, [focused, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={tabStyles.iconContainer}>
      <Animated.View style={[animatedStyle, multi && !focused && tabStyles.dimmed]}>
        <Icon
          name={TAB_ICON_MAP[name] || 'circle'}
          size={22}
          color={multi ? (sectionColor(name, isDark) ?? colors.primary) : focused ? colors.primary : colors.textMuted}
        />
      </Animated.View>
      {focused && <View style={tabStyles.focusDot} />}
    </View>
  );
};

const createTabBarStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  dimmed: { opacity: 0.55 },
  iconContainer: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  focusDot: {
    position: 'absolute' as const,
    top: -6,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
});

const mainTabsStyles = StyleSheet.create({
  container: { flex: 1 },
});

const AdaptiveHomeScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const mode = useAppStore(s => s.settings.appearance?.layoutMode ?? 'standard');
  // Windows gets its own compact desktop dashboard, whatever home layout mode the phone setting holds.
  if (currentTarget() === 'windows') return <DesktopHomeScreen navigation={navigation} />;
  if (mode === 'standard') return <HomeScreen navigation={navigation} />;
  return <QuickHomeScreen navigation={navigation} mode={mode} />;
};

// Shortcut tabs open a full-screen destination; their own page is never shown.
const EmptyTabPage: React.FC = () => null;

const TAB_PAGES: Partial<Record<NavItemId, React.ComponentType<any>>> = {
  home: AdaptiveHomeScreen, chats: ChatsListScreen, workspace: WorkspaceScreen, models: ModelsScreen, settings: SettingsScreen,
  brief: DailyBriefScreen, agents: AgentsScreen, more: MoreScreen, tools: ToolsTabScreen, // Tools is a page so the phone bar stays; Artifacts and Tasks open full screens
};
// On a phone every main page carries the Atlantis top bar (mark, place, active agent, emergency); More draws its own.
const TAB_TEST_IDS: Record<string, string> = {
  HomeTab: 'home-tab', ChatsTab: 'chats-tab', ProjectsTab: 'projects-tab', ModelsTab: 'models-tab', SettingsTab: 'settings-tab',
};

// Main Tab Navigator
const MainTabs: React.FC = () => {
  const { colors, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const navBar = useAppStore((s) => s.settings?.navBar);
  const appearance = useAppStore((s) => s.settings?.appearance);
  const still = useMotionReduced();
  const shell = useShellNav(); // bar, rail or sidebar; re-renders only when that changes, not on every pixel of a resize
  useNavigationAvailability();
  const { order, visible, labels } = resolveShellNav(navBar, shell.destinations);
  const bottomInset = Math.max(insets.bottom, 20);
  const density = appearance?.density ?? (appearance?.layoutMode === 'compact' ? 'compact' : appearance?.layoutMode === 'simple' ? 'spacious' : 'comfortable');
  const bar = density === 'compact' ? (labels ? 48 : 43) : density === 'spacious' ? (labels ? 70 : 57) : (labels ? 60 : 48);
  const tabBarHeight = bar + bottomInset;
  const navigationRail = shell.nav !== 'bottom'; const desktopNav = shell.kind === 'desktop'; // Windows: the desktop sidebar is the navigation
  const barStyle = navigationRail
    ? {
      backgroundColor: colors.surface,
      borderRightColor: colors.border,
      borderRightWidth: 1,
      borderTopWidth: 0,
      paddingTop: insets.top + 12,
      paddingBottom: insets.bottom,
      paddingLeft: insets.left,
      minWidth: 88 + insets.left,
    }
    : {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      height: tabBarHeight,
      paddingBottom: bottomInset,
      paddingTop: density === 'compact' ? 4 : density === 'spacious' ? 13 : 10,
      ...shadows.medium,
    };
  const fab = useMainTabFab(visible, (id) => !!TAB_PAGES[id as NavItemId], desktopNav);
  return (
    <View style={mainTabsStyles.container}>
      <Tab.Navigator
        // Start on the first shown tab that is a real page (a shortcut has no page of its own).
        initialRouteName={fab.initialTab as keyof MainTabParamList}
        backBehavior="history"
        screenListeners={({ route, navigation }) => ({ focus: () => fab.onTabFocus(route.name), tabPress: (event) => guardTabPress(route.name, () => (navigation as { navigate: (name: any) => void }).navigate(route.name), event) })}
        screenOptions={({ route }) => ({
          headerShown: false,
          animation: still ? 'none' : 'fade',
          lazy: true,
          tabBarShowLabel: labels,
          tabBarPosition: navigationRail ? 'left' : 'bottom',
          tabBarVariant: navigationRail ? 'material' : 'uikit',
          tabBarStyle: desktopNav ? HIDDEN_BAR : barStyle,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarIcon: ({ focused }) => renderTabBarIcon(route.name, focused),
          sceneStyle: readableContentStyle(),
          tabBarLabelStyle: {
            fontSize: FONT_SIZE.caption,
            fontWeight: '400' as const,
          },
        })}
      >
        {/* Every destination stays a registered route so navigate('ModelsTab') works when it is off the bar. */}
        {order.map((id) => {
          const item = NAV_ITEMS.find((i) => i.id === id)!;
          const shown = visible.includes(id);
          return (
            <Tab.Screen
              key={item.route}
              name={item.route as keyof MainTabParamList}
              component={TAB_PAGES[id] ?? EmptyTabPage}
              options={{
                tabBarLabel: item.label,
                tabBarButtonTestID: TAB_TEST_IDS[item.route] ?? `${id}-tab`,
                ...phoneTopBarOptions(id, shell.kind === 'phone'),
                ...(shown ? {} : { tabBarButton: () => null, tabBarItemStyle: { display: 'none' as const } }),
              }}
              listeners={({ navigation }) => ({
                // Hold a tab for the thing you most often want from it (New chat, Practice call, Search...).
                tabLongPress: () => {
                  const hold = TAB_LONG_PRESS[id];
                  if (!hold) return;
                  triggerHaptic('impactMedium');
                  if (hold.link) openAppLink(hold.link);
                  else if (hold.screen) (navigation.getParent() as any)?.navigate(hold.screen);
                },
                tabPress: (e: { preventDefault: () => void }) => {
                  triggerHaptic('selection');
                  if (item.target && !TAB_PAGES[id]) { // a destination with a page of its own stays a tab
                    e.preventDefault();
                    (navigation.getParent() as any)?.navigate(item.target);
                  }
                },
              })}
            />
          );
        })}
      </Tab.Navigator>
      <GlobalNewChatFab show={fab.show} bottom={navigationRail ? Math.max(insets.bottom, 16) + 12 : tabBarHeight + 16} />
    </View >
  );
};

// Root Navigator — SpotlightTourProvider wraps entire stack so all screens
// (both tab screens and RootStack screens) can use useSpotlightTour()
/** The tab bar icon element, built outside the navigator so it is not a component created during render. */
function renderTabBarIcon(name: string, focused: boolean) {
  return <TabBarIcon name={name} focused={focused} />;
}

export const AppNavigator: React.FC = () => {
  // Reduced motion (Appearance, or the device setting) turns screen transitions off.
  const still = useMotionReduced();
  const modalOptions = { presentation: 'modal' as const, animation: still ? 'none' as const : 'slide_from_bottom' as const };
  const { colors, isDark } = useTheme();
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const downloadedModels = useAppStore((s) => s.downloadedModels);
  const steps = useMemo(() => createSpotlightSteps(), []);
  // Reactive: screens registered at runtime 
  // mount as real routes live, without an app restart.
  const registeredScreens = useRegisteredScreens();

  // Determine initial route
  let initialRoute: keyof RootStackParamList = 'Onboarding';
  if (hasCompletedOnboarding) {
    initialRoute = downloadedModels.length > 0 ? 'Main' : 'ModelDownload';
  }

  return (
    <SpotlightTourProvider
      steps={steps}
      overlayColor="black"
      overlayOpacity={isDark ? 0.78 : 0.62}
      onBackdropPress="stop"
      motion="fade"
      shape={{ type: 'rectangle', padding: 8 }}
    >
      <WideNavLayout enabled={hasCompletedOnboarding}>
      <RootStack.Navigator
        initialRouteName={initialRoute}
        screenLayout={screenErrorLayout}
        screenOptions={() => ({
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: still ? 'none' : 'slide_from_right',
        })}
      >
        <RootStack.Screen name="Onboarding" component={OnboardingScreen} />
        <RootStack.Screen name="ModelDownload" component={ModelDownloadScreen} />
        <RootStack.Screen name="Main" component={MainTabs} />
        <RootStack.Screen name="Chat" component={TabletChatRoute} />
        <RootStack.Screen name="ProjectDetail" component={ProjectDetailScreen} />
        <RootStack.Screen name="ProjectChats" component={ProjectChatsScreen} />
        <RootStack.Screen name="ProjectEdit" component={ProjectEditScreen} options={modalOptions} />
        <RootStack.Screen name="AgentEdit" component={AgentEditScreen} options={modalOptions} />
        <RootStack.Screen name="TeachList" component={LearningListScreen} />
        <RootStack.Screen name="Workflows" component={WorkflowsScreen} />
        <RootStack.Screen name="Sensors" component={SensorsScreen} />
        <RootStack.Screen name="CallSetup" component={CallSetupScreen} />
        <RootStack.Screen name="CpaPrep" component={CpaPrepScreen} />
        <RootStack.Screen name="CpaExam" component={CpaExamScreen} />
        <RootStack.Screen name="Learning" component={LearningScreen} />
        <RootStack.Screen name="Knowledge" component={KnowledgeScreen} />
        <RootStack.Screen name="Emergency" component={EmergencyScreen} />
        <RootStack.Screen name="OfflineLibrary" component={OfflineLibraryScreen} />
        <RootStack.Screen name="OfflineFeed" component={OfflineFeedScreen} options={{ headerShown: false }} /><RootStack.Screen name="WidgetDesigner" component={WidgetDesignerScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Database" component={BESIDE.Database} options={{ headerShown: false }} />
        <RootStack.Screen name="People" component={PeopleScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="CodingRules" component={CodingRulesScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="CodeSandbox" component={BESIDE.CodeSandbox} options={{ headerShown: false }} />
        <RootStack.Screen name="LearningPath" component={LearningPathScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="ResumeTools" component={ResumeToolsScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="CodePreview" component={BESIDE.CodePreview} options={{ headerShown: false }} />
        <RootStack.Screen name="AccountingImport" component={AccountingImportScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="SurvivalManual" component={SurvivalManualScreen} />
        <RootStack.Screen name="Phrases" component={PhrasesScreen} />
        <RootStack.Screen name="Teams" component={TeamsScreen} />
        <RootStack.Screen name="TeamDetail" component={TeamDetailScreen} />
        <RootStack.Screen name="Translator" component={TranslatorScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Radio" component={RadioScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="StormWatch" component={StormWatchScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="TimeCapsule" component={TimeCapsuleScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Formula" component={FormulaScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Statistics" component={StatisticsScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="AskNotes" component={AskNotesScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="TeachBack" component={TeachBackScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Roundtable" component={RoundtableScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="PhotoStudio" component={PhotoStudioScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Trail" component={TrailScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Currency" component={CurrencyScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Journal" component={JournalScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Trip" component={TripScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="AskDocument" component={DocumentQAScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="LongRun" component={LongRunScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Study" component={StudyScreen} />
        <RootStack.Screen name="Practice" component={PracticeScreen} />
        <RootStack.Screen name="Planner" component={PlannerScreen} />
        <RootStack.Screen name="Rubric" component={RubricScreen} />
        <RootStack.Screen name="Compass" component={CompassScreen} />
        <RootStack.Screen name="Maps" component={MapsScreen} />
        <RootStack.Screen name="AtlasHub" component={AtlasHubScreen} />
        <RootStack.Screen name="ModelHub" component={ModelHubScreen} />
        <RootStack.Screen name="MyModels" component={MyModelsScreen} />
        <RootStack.Screen name="ModelTest" component={ModelTestScreen} />
        <RootStack.Screen name="DailyBrief" component={DailyBriefScreen} />
        <RootStack.Screen name="KnowledgeBase" component={BESIDE.KnowledgeBase} />
        <RootStack.Screen name="ProjectDocument" component={BESIDE.ProjectDocument} getId={tabScreenId('ProjectDocument')} />
        <RootStack.Screen name="Artifacts" component={BESIDE.Artifacts} getId={tabScreenId('Artifacts')} />
        <RootStack.Screen name="Recorder" component={RecorderScreen} />
        <RootStack.Screen name="RecordingDetail" component={RecordingDetailScreen} />
        <RootStack.Screen name="Language" component={LanguageScreen} />
        <RootStack.Screen name="VacationBasics" component={VacationBasicsScreen} />
        <RootStack.Screen name="Lesson" component={LessonScreen} />
        <RootStack.Screen name="Listening" component={ListeningScreen} />
        <RootStack.Screen name="Call" component={CallScreen} />
        <RootStack.Screen name="Crossword" component={CrosswordScreen} />
        <RootStack.Screen name="Search" component={SearchScreen} />
        <RootStack.Screen name="Skills" component={SkillsScreen} />
        <RootStack.Screen name="Outreach" component={OutreachScreen} />
        <RootStack.Screen name="Schedule" component={ScheduledTasksRoute} />
        <RootStack.Screen name="GitHub" component={GitHubScreen} />
        <RootStack.Screen name="Approvals" component={ApprovalsScreen} />
        <RootStack.Screen name="AboutYou" component={AboutYouScreen} />
        <RootStack.Screen name="Pins" component={PinsScreen} />
        <RootStack.Screen name="Topics" component={TopicsScreen} />
        <RootStack.Screen name="TopicBoard" component={TopicBoardScreen} />
        <RootStack.Screen name="VacationGame" component={VacationGameScreen} />
        <RootStack.Screen name="TopicSquare" component={TopicSquareScreen} />
        <RootStack.Screen name="Share" component={ShareScreen} />
        <RootStack.Screen name="WordSearch" component={WordSearchScreen} />
        <RootStack.Screen name="WordBook" component={WordBookScreen} />
        <RootStack.Screen name="DocumentPreview" component={BESIDE.DocumentPreview} />
        <RootStack.Screen name="ModelSettings" component={ModelSettingsScreen} />
        <RootStack.Screen name="RemoteServers" component={RemoteServersScreen} />
        <RootStack.Screen name="DeviceInfo" component={DeviceInfoScreen} />
        <RootStack.Screen name="StorageSettings" component={StorageSettingsScreen} />
        <RootStack.Screen name="SecuritySettings" component={SecuritySettingsScreen} />
        <RootStack.Screen name="Appearance" component={AppearanceScreen} />
        <RootStack.Screen name="Backup" component={BackupScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="AssistantAccess" component={AssistantAccessScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="BackgroundSettings" component={BackgroundSettingsScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="TaskCenter" component={BESIDE.TaskCenter} options={{ headerShown: false }} />
        <RootStack.Screen name="BriefingPaper" component={BriefingPaperScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Presentations" component={PresentationScreen} />
        <RootStack.Screen name="MusicStudio" component={MusicStudioScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="ScoreEditor" component={ScoreEditorScreen as any} options={{ headerShown: false }} />
        <RootStack.Screen name="Compose" component={ComposeScreen as any} options={{ headerShown: false }} />
        <RootStack.Screen name="ReadAloud" component={ReadAloudScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="VoiceLab" component={VoiceLabScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="QualityChecklist" component={QualityChecklistScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="SelfCheck" component={SelfCheckScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="DrugReference" component={DrugReferenceScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="Browser" component={BrowserScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="AgentActivity" component={AgentActivityScreen} options={{ headerShown: false }} />
        <RootStack.Screen name="LearningReliability" component={LearningReliabilityScreen} options={{ headerShown: false }} />
        <RootStack.Screen
          name="About"
          component={AboutScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen name="Tools" component={ToolsScreen} />
        <RootStack.Screen name="ToolAudit" component={ToolAuditScreen} />
        <RootStack.Screen name="NoiseMeter" component={NoiseMeterScreen} />
        <RootStack.Screen name="MetalDetector" component={MetalDetectorScreen} />
        <RootStack.Screen name="Pedometer" component={PedometerScreen} />
        <RootStack.Screen name="FieldGuides" component={FieldGuidesScreen} />
        <RootStack.Screen name="FieldCalc" component={BESIDE.FieldCalc} />
        <RootStack.Screen name="DownloadManager" component={DownloadManagerScreen} options={modalOptions} />
        <RootStack.Screen name="Gallery" component={GalleryScreen} options={modalOptions} />
        {registeredScreens.map(s => (
          <RootStack.Screen key={s.name} name={s.name as any} component={s.component} getId={tabScreenId(s.name)} />
        ))}
      </RootStack.Navigator>
      </WideNavLayout>
      <AppReducedMotion />
    </SpotlightTourProvider>
  );
};
