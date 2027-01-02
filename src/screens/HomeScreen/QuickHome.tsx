/* eslint-disable prefer-template, complexity */
import { agentModeOffered } from '../../platform/agentScope';
import React from 'react';
import { ScrollView, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import type { LayoutMode } from '../../theme/appearance';
import { useAppStore } from '../../stores/appStore';
import { useRemoteServerStore } from '../../stores/remoteServerStore';
import { LoadModelSheet } from '../../components/LoadModelSheet';
import { arrangeTiles, defaultHiddenTiles, moveTile, moveTileTo, toggleFavoriteTile, toggleTile } from './homeTiles';
import { useTileDrag } from './useTileDrag';
import { ScreenBackground } from '../../components/ScreenBackground';
import { HomeShortcutsCard, useShortcutLauncher } from './HomeShortcutsCard';
import { useCallLaunch } from './callLaunch';
import { useNudges } from '../../atlasTools/nudges';
import { useHomeShortcuts, widgetIcon, type HomeShortcut } from './homeShortcutStore';
import { HomeSearch, HomeStudyCard } from './HomeStudyCard';
import { TILE } from '../../theme/tilePalette';
import { pick } from '../../utils/pick';
import { shownOnly } from '../../platform/featureSupport';
import { agentModeSummary } from '../../assistant/agentModeCopy';
import { codingModeSummary } from '../../coding/codingModeCopy';
import { startAgentChat } from '../../chats/startAgentChat';
import { startCodingChat } from '../../chats/startCodingChat';
import { openTarget } from './openTargets';
import { HUE } from '../../design/hues';
import { useShellNav } from '../../design/useShellNav';
import { tabTopEdges } from '../../phone/tabTopEdges';
import { homeKindLabel, homeTileKind } from './homeTaxonomy';
import { SPACING, TYPOGRAPHY } from '../../constants';

type Props = { navigation: any; mode: LayoutMode };
type Destination = { key: string; label: string; hint: string; icon: string; tab?: string; screen?: string; action?: 'load' | 'agent' | 'coding'; optional?: boolean; /** A widget the person made: pressing it runs this instead of opening a screen. */ widget?: HomeShortcut; tint: string; tintDark: string; color: [string, string] };
const WIDGET_COLORS = [TILE.sky, TILE.green, TILE.amber, TILE.violet, TILE.teal, TILE.rose, TILE.pink, TILE.cyan, TILE.red, TILE.blue];
const WIDGET_HINT: Record<string, string> = { call: 'Starts a call', chat: 'Opens a chat', 'resume-last': 'Back to your last chat', 'resume-most': 'Back to your most-used chat', 'model-picker': 'Pick the AI model', 'music-studio': 'Music Studio', 'music-player': 'Your music', learning: 'Teach the AI', 'learning-status': 'Learning progress', 'daily-brief': 'Daily briefing', recorder: 'Recorder', compass: 'Compass', 'read-aloud': 'Read aloud', course: 'Opens a course', project: 'Opens a project', practice: 'Practice', review: 'Questions to review', feed: 'The newest offline feed', jobs: 'Job applications', clients: 'Client deadlines', watchers: 'What Atlantis watches', open: 'Opens a screen' };
/** A widget the person made, shown as a tile like the built-in ones. */
export const widgetTile = (w: HomeShortcut, index: number): Destination => ({ key: `widget-${w.id}`, label: w.title, hint: (w.action === 'open' ? openTarget(w.target)?.hint : undefined) ?? WIDGET_HINT[w.action || 'chat'] ?? 'Home widget', icon: widgetIcon(w), widget: w, ...WIDGET_COLORS[index % WIDGET_COLORS.length] });
const destinations: Destination[] = [
  { key: 'chat', label: 'Chat', hint: 'Talk with your local AI', icon: 'message-circle', tab: 'ChatsTab', ...TILE.sky },
  { key: 'agent', label: 'Agent mode', hint: agentModeSummary(), icon: 'cpu', action: 'agent', ...TILE.rose },
  { key: 'coding', label: 'Coding', hint: codingModeSummary(), icon: 'code', action: 'coding', ...TILE.green },
  { key: 'call', label: 'Call', hint: 'Talk hands-free with an agent you choose, using a model and project folder you choose', icon: 'phone', screen: 'CallSetup', ...TILE.sky },
  { key: 'music', label: 'Music Studio', hint: 'Pick a style and a small band plays an original tune', icon: 'music', screen: 'MusicStudio', optional: true, ...TILE.pink },
  { key: 'projects', label: 'Projects', hint: 'Your organized work', icon: 'folder', tab: 'ProjectsTab', ...TILE.green },
  { key: 'models', label: 'Get models', hint: 'Download or import AI models', icon: 'download', tab: 'ModelsTab', ...TILE.amber },
  { key: 'load', label: 'Load a model', hint: 'Pick the AI that answers in chat', icon: 'zap', action: 'load', ...TILE.amber },
  { key: 'brief', label: 'Daily briefing', hint: "Today's news, in your voice", icon: 'sun', screen: 'DailyBrief', ...TILE.violet },
  { key: 'read', label: 'Read aloud', hint: 'Have text or a document read to you, in any voice', icon: 'volume-2', screen: 'ReadAloud', ...TILE.teal },
  { key: 'workflows', label: 'Multi-step helpers', hint: 'Bank statement to CSV, repair help, dinner from what you have, explain a letter, contracts and more', icon: 'list', screen: 'Workflows', ...TILE.amber },
  { key: 'recorder', label: 'Recorder', hint: 'Record a talk, get a transcript with speakers', icon: 'mic', screen: 'Recorder', ...TILE.red },
  { key: 'language', label: 'Learn a language', hint: 'Lessons, games and practice calls', icon: 'book', screen: 'Language', ...TILE.teal },
  { key: 'topics', label: 'Learn a topic', hint: 'AI makes lessons, quizzes and exercises. You read and practice them', icon: 'grid', screen: 'Topics', ...TILE.blue },
  { key: 'teach', label: 'Teach the AI', hint: 'AI researches a subject and builds its own knowledge. You can then ask it anything about that subject', icon: 'trending-up', screen: 'TeachList', ...TILE.teal },
  { key: 'textbook', label: 'Knowledge & library', hint: 'Your documents, notes and offline books in one place: ask questions or practice', icon: 'book-open', screen: 'KnowledgeLibrary', ...TILE.blue },
  { key: 'gallery', label: 'Gallery', hint: 'Images generated by the AI', icon: 'image', screen: 'Gallery', optional: true, ...TILE.rose },
  { key: 'maps', label: 'Maps', hint: 'Offline maps and saved places, no internet needed', icon: 'map', screen: 'Maps', optional: true, ...TILE.blue },
  { key: 'planner', label: 'Planner', hint: 'Exam dates, topics and a day-by-day study schedule', icon: 'calendar', screen: 'Planner', optional: true, ...TILE.amber },
  { key: 'workspace', label: 'Workspace', hint: 'Your files and Atlantis documents', icon: 'folder', tab: 'ProjectsTab', optional: true, ...TILE.green },
  { key: 'askdoc', label: 'Ask a document', hint: 'Pick one long file and ask it questions; each answer says which passages it came from', icon: 'file-text', screen: 'AskDocument', optional: true, ...TILE.blue },
  { key: 'longrun', label: 'Long run', hint: 'Pick a folder of documents and one job; the AI works through them while you are away and saves one report file', icon: 'layers', screen: 'LongRun', optional: true, ...TILE.blue },
  { key: 'trip', label: 'Trip kit', hint: 'The language and money of a trip, phrases translated for it, and a packing list', icon: 'briefcase', screen: 'Trip', optional: true, ...TILE.teal },
  { key: 'formula', label: 'Formula helper', hint: 'Say what you need, paste a few rows, and get a spreadsheet formula that has been tried on them', icon: 'percent', screen: 'Formula', optional: true, ...TILE.green },
  { key: 'statistics', label: 'Statistics', hint: 'Fit regressions, check residuals and export results', icon: 'trending-up', screen: 'Statistics', optional: true, ...TILE.blue },
  { key: 'asknotes', label: 'Ask my notes', hint: 'Ask what you wrote, said and decided: journal, chats, recordings and trips, with the source of each answer', icon: 'search', screen: 'AskNotes', optional: true, ...TILE.blue },
  { key: 'teachback', label: 'Teach it back', hint: 'Explain what you are learning in your own words and see which key points of the source you missed', icon: 'users', screen: 'TeachBack', optional: true, ...TILE.teal },
  { key: 'trail', label: 'Trail', hint: 'Record a walk with the GPS, follow it back to the start with no signal, and write a journal page from it', icon: 'navigation', screen: 'Trail', optional: true, ...TILE.teal },
  { key: 'currency', label: 'Currency', hint: 'Convert money. Rates are kept on the phone with their date', icon: 'dollar-sign', screen: 'Currency', optional: true, ...TILE.green },
  { key: 'storm', label: 'Storm watch', hint: 'Is the weather turning? The barometer decides the level and the AI explains it', icon: 'cloud-lightning', screen: 'StormWatch', optional: true, ...TILE.cyan },
  { key: 'radio', label: 'AI radio', hint: 'An endless station: songs of every genre, some with a poem read over them', icon: 'radio', screen: 'Radio', optional: true, ...TILE.violet },
  { key: 'translator', label: 'Translator', hint: 'Translate text, speech, a conversation or a picture, on the phone', icon: 'repeat', screen: 'Translator', optional: true, ...TILE.blue },
  { key: 'phrases', label: 'Phrases', hint: 'Useful phrases for travel or emergencies', icon: 'message-square', screen: 'Phrases', optional: true, ...TILE.violet },
  { key: 'practice', label: 'Practice', hint: 'Quiz yourself on a knowledge base project', icon: 'check-square', screen: 'Knowledge', optional: true, ...TILE.teal },
  { key: 'emergency', label: 'Emergency', hint: 'Offline emergency cards and first aid', icon: 'alert-triangle', screen: 'Emergency', optional: true, ...TILE.red },
  { key: 'survival', label: 'Survival manual', hint: 'The field manual, offline', icon: 'life-buoy', screen: 'SurvivalManual', optional: true, ...TILE.green },
  { key: 'atlashub', label: 'Atlas agent', hint: 'Emergency, offline library, off-grid mode, maps and phrases', icon: 'life-buoy', screen: 'AtlasHub', optional: true, ...TILE.blue },
  { key: 'sensors', label: 'Sensors', hint: 'Every sensor on this phone: GPS, pressure, light, motion and more', icon: 'cpu', screen: 'Sensors', optional: true, ...TILE.cyan },
  { key: 'compass', label: 'Compass', hint: 'Works with no signal, uses phone sensors', icon: 'compass', screen: 'Compass', optional: true, ...TILE.violet },
  { key: 'feed', label: 'Offline feed', hint: 'Channels, posts and comment threads written on the phone', icon: 'rss', screen: 'OfflineFeed', optional: true, ...TILE.violet },
  { key: 'jobs', label: 'Job applications', hint: 'Each posting with a company brief, tailored resume, cover letter and interview practice', icon: 'briefcase', screen: 'Jobs', optional: true, ...TILE.blue },
  { key: 'folders', label: 'Files & folders', hint: 'Ask about the files in a folder, or tidy a folder (nothing is deleted)', icon: 'folder', screen: 'FilesFolders', optional: true, ...TILE.cyan },
  { key: 'quick', label: 'Quick answer', hint: 'A short answer from the web, with sources', icon: 'zap', screen: 'QuickAnswer', optional: true, ...TILE.cyan },
  { key: 'lookup', label: 'Look up a picture', hint: 'Circle part of a picture to ask about it, or select and copy its text', icon: 'crop', screen: 'LookUp', optional: true, ...TILE.cyan },
  { key: 'roundtable', label: 'Roundtable', hint: 'Mock interview, resume roast, business team, idea stress test and more', icon: 'users', screen: 'Roundtable', optional: true, ...TILE.amber },
  { key: 'documents-workspace', label: 'Documents & data', hint: 'Documents, PDF forms, slide decks, CSV editor and previews in one place', icon: 'file-text', screen: 'DocumentsData', optional: true, ...TILE.blue },
  { key: 'watchers', label: 'Watchers', hint: 'Web pages, GitHub repos, YouTube channels and company results Atlantis watches', icon: 'eye', screen: 'Watchers', optional: true, ...TILE.teal },
  { key: 'widgets', label: 'Widgets', hint: 'Make a widget or design a home-screen widget', icon: 'layout', screen: 'WidgetStudio', optional: true, ...TILE.violet },
  { key: 'map', label: 'People, projects and places', hint: 'The map Atlantis keeps across chats', icon: 'share-2', screen: 'Ontology', optional: true, ...TILE.blue },
  { key: 'litreview', label: 'Literature review', hint: 'Papers for one review and what each is missing', icon: 'book', screen: 'LiteratureReview', optional: true, ...TILE.amber },
  { key: 'schedule', label: 'Scheduled tasks', hint: 'Tasks that run later, every day or overnight', icon: 'clock', screen: 'Schedule', optional: true, ...TILE.amber },
  { key: 'code-workspace', label: 'Code workspace', hint: 'Code editor, sandbox, coding rules and GitHub steps in one place', icon: 'code', screen: 'CodeWorkspace', optional: true, ...TILE.green },
  { key: 'settings', label: 'Settings', hint: 'Personalize Atlantis', icon: 'settings', tab: 'SettingsTab', ...TILE.rose },
];
const FOCUS = ['chat', 'agent', 'coding', 'language', 'brief'];

/** Simple, compact, colorful, grid and focus actually change the navigation experience, not just the palette. */
export const QuickHomeScreen: React.FC<Props> = ({ navigation, mode }) => {
  const { colors, isDark } = useTheme();
  const shell = useShellNav();
  const compact = mode === 'compact';
  const grid = mode === 'grid';
  const focus = mode === 'focus';
  const colorful = mode === 'colorful';
  const simple = mode === 'simple' || focus;
  const tiles = compact || grid;
  const savedPrefs = useAppStore((st) => st.settings.homeTiles);
  const updateSettings = useAppStore((st) => st.updateSettings);
  const [editing, setEditing] = React.useState(false);
  const [lastHiddenStudy, setLastHiddenStudy] = React.useState(false);
  const [loadOpen, setLoadOpen] = React.useState(false);
  const widgets = useHomeShortcuts((st) => st.shortcuts);
  const { launch: launchWidget, launchingId } = useShortcutLauncher(navigation);
  const launchStatus = useCallLaunch((st) => st.status);
  const activeRemoteTextModelId = useRemoteServerStore((st) => {
    if (!st.activeServerId || !st.activeRemoteTextModelId) return null;
    const known = (st.discoveredModels[st.activeServerId] || []).some((m) => m.id === st.activeRemoteTextModelId);
    return known ? st.activeRemoteTextModelId : null;
  });
  const showStudy = useNudges((st) => st.homeStudy);
  const setNudge = useNudges((st) => st.setNudge);
  // Widgets the person made are tiles too: they can be moved among the built-in ones (they are changed and removed under "My home widgets").
  const widgetItems = focus ? [] : widgets.map(widgetTile);
  const available = shownOnly(destinations, (d) => d.screen).filter((d) => d.action !== 'agent' || agentModeOffered());
  const everything = [...available, ...widgetItems];
  const keys = everything.map((d) => d.key);
  // Home stays short: only the core tiles, favorites and widgets the person made show until they favorite more under Customize.
  const favorites = savedPrefs?.favorites ?? [];
  const prefs = { ...savedPrefs, favorites, hidden: savedPrefs?.hidden ?? defaultHiddenTiles(keys, favorites) };
  const byKey = (k: string) => everything.find((d) => d.key === k);
  const shownKeys = arrangeTiles(keys, prefs, editing);
  const items = (focus ? shownKeys.filter((k) => FOCUS.includes(k)) : shownKeys)
    .map(byKey)
    .filter((item): item is Destination => !!item);
  const hiddenSet = new Set(prefs?.hidden ?? []);
  const favoriteSet = new Set(favorites);
  const save = (next: { order?: string[]; hidden?: string[]; favorites?: string[] }) => updateSettings({
    homeTiles: { order: prefs.order, hidden: prefs.hidden, favorites: prefs.favorites, ...next },
  });
  const drag = useTileDrag((key, onto) => save(moveTileTo(keys, prefs, { key, onto })), items.map((i) => i.key));
  const fontSize = simple ? 21 : compact ? 16 : 18;
  const padding = compact ? 10 : simple ? 22 : grid ? 16 : 17;
  // Sizes for the chosen layout mode, worked out once so the styles below only read them.
  const look = {
    screenPad: compact ? 12 : 22, title: simple ? 31 : compact ? 24 : 29, sub: simple ? 18 : 14, subGap: compact ? 10 : 20,
    listDir: tiles ? 'row' as const : 'column' as const, listGap: tiles ? 8 : 12,
    tileDir: tiles ? 'column' as const : 'row' as const, tileBasis: tiles ? '47%' as const : undefined, tileGrow: tiles ? 1 : 0,
    tileRadius: compact ? 10 : simple ? 19 : 15, tileHeight: focus ? 120 : grid ? 140 : simple ? 92 : compact ? 90 : 76, tileGap: tiles ? 8 : 15,
    tileJustify: grid ? 'center' as const : undefined, badge: simple ? 46 : grid ? 54 : 36, textFlex: tiles ? undefined : 1,
    hint: simple ? 15 : 12,
    textAlign: tiles ? 'center' as const : 'flex-start' as const,
  };
  const go = (item: Destination) => {
    const target = navigation.getParent?.() ?? navigation;
    if (item.widget) void launchWidget(item.widget);
    else if (item.action === 'load') setLoadOpen(true);
    else if (item.action === 'agent') { const id = startAgentChat(); if (id) navigation.navigate('Chat', { conversationId: id }); else navigation.navigate('ModelsTab', { initialTab: 'text' }); }
    else if (item.action === 'coding') { const id = startCodingChat(); if (id) navigation.navigate('Chat', { conversationId: id }); else navigation.navigate('ModelsTab', { initialTab: 'text' }); }
    else if (item.tab) navigation.navigate(item.tab);
    else if (item.screen) target?.navigate?.(item.screen);
  };
  return (
    <SafeAreaView style={[staticStyles.h1, { backgroundColor: colors.background }]} edges={tabTopEdges(shell.kind)}>
      <ScreenBackground screenKey="Home" />
      <ScrollView testID={'home-' + mode} scrollEnabled={!drag.dragging} contentContainerStyle={[staticStyles.h14, { padding: look.screenPad }]}>
        <Text accessibilityRole="header" style={[staticStyles.h2, { color: colors.text, fontSize: look.title }]}>Atlantis</Text>
        <Text style={[staticStyles.h3, { color: colors.textSecondary, fontSize: look.sub, marginBottom: look.subGap }]}>
          {focus ? 'What do you want to do?' : simple ? 'What would you like to do?' : compact ? 'Quick access' : 'Choose something to explore'}
        </Text>
        <HomeSearch navigation={navigation} tiles={available.map((d) => ({ key: d.key, label: d.label, hint: d.hint }))} onTile={(k) => { const item = byKey(k); if (item) go(item); }} />
        {/* The study and reminders card can be hidden for good; while customizing, a switch brings it back. */}
        {showStudy && <HomeStudyCard navigation={navigation} />}
        {editing && (
          <>
            <TouchableOpacity testID="home-study-toggle" accessibilityRole="switch" accessibilityState={{ checked: showStudy }} accessibilityLabel={showStudy ? 'Hide the study and reminders card' : 'Show the study and reminders card'}
              onPress={() => { const next = !showStudy; setNudge('homeStudy', next); setLastHiddenStudy(!next); }} style={staticStyles.h15}>
              <Icon name={showStudy ? 'eye' : 'eye-off'} size={18} color={colors.primary} />
              <Text style={{ color: colors.primary }}>{showStudy ? 'Hide the study and reminders card' : 'Show the study and reminders card'}</Text>
            </TouchableOpacity>
            {!showStudy && lastHiddenStudy && (
              <TouchableOpacity testID="home-study-undo" accessibilityRole="button" accessibilityLabel="Undo hiding the study and reminders card" onPress={() => { setNudge('homeStudy', true); setLastHiddenStudy(false); }} style={staticStyles.h15}>
                <Icon name="rotate-ccw" size={18} color={colors.primary} />
                <Text style={{ color: colors.primary }}>Undo hiding the study and reminders card</Text>
              </TouchableOpacity>
            )}
          </>
        )}
        <View testID="home-tile-list" {...drag.listProps} style={[staticStyles.h4, { flexDirection: look.listDir, gap: look.listGap }]}>
          {items.map((item, itemIndex) => {
            const accent = item.color[isDark ? 1 : 0];
            const colored = colorful || grid;
            const first = itemIndex === 0;
            const last = itemIndex === items.length - 1;
            const tileStyle = [staticStyles.h5, drag.dragging === item.key && staticStyles.lifted, { opacity: pick(editing && hiddenSet.has(item.key), 0.45, 1), flexDirection: look.tileDir, flexBasis: look.tileBasis, flexGrow: look.tileGrow, backgroundColor: colored ? (isDark ? item.tintDark : item.tint) : colors.surface, borderColor: colored ? accent : colors.border, borderRadius: look.tileRadius, padding, minHeight: look.tileHeight, gap: look.tileGap, justifyContent: look.tileJustify }];
            return (
              <View key={item.key} style={tileStyle}>
                <TouchableOpacity testID={'quick-home-' + item.key} {...drag.tileProps(item.key, !focus && !editing)}
                  disabled={editing}
                  accessibilityRole="button" accessibilityLabel={item.label + '. ' + item.hint}
                  accessibilityState={{ disabled: editing }}
                  accessibilityHint={!focus && !editing ? 'Press and hold to move this tile' : undefined}
                  onPress={() => go(item)}
                  style={[staticStyles.tilePress, { flexDirection: look.tileDir, gap: look.tileGap, justifyContent: look.tileJustify }]}>
                  <View style={[staticStyles.h6, { width: look.badge, height: look.badge, backgroundColor: colored ? (isDark ? colors.surfaceLight : HUE.white) : colors.surfaceLight }]}>
                    <Icon name={item.icon} size={simple ? 26 : grid ? 30 : 21} color={colored ? accent : colors.primary} />
                  </View>
                  <View style={{ flex: look.textFlex, alignItems: look.textAlign }}>
                    <Text style={[staticStyles.h7, { fontSize, color: colors.text }]}>{item.label}</Text>
                    {editing && <Text style={[staticStyles.h16, { color: colors.textSecondary }]} testID={'tile-kind-' + item.key}>{homeKindLabel(homeTileKind(item.key, item.action, !!item.widget))}</Text>}
                    {(!tiles || (item.widget && launchingId === item.widget.id)) && <Text style={[staticStyles.h8, { color: colors.textSecondary, fontSize: look.hint }]} testID={item.widget && launchingId === item.widget.id ? 'widget-launch-status' : undefined}>{item.widget && launchingId === item.widget.id ? (launchStatus ?? 'Starting…') : item.hint}</Text>}
                  </View>
                  {!tiles && !editing && <Icon name="chevron-right" size={simple ? 23 : 19} color={colors.textMuted} />}
                </TouchableOpacity>
                {editing && (
                  <View style={staticStyles.h9}>
                    <TouchableOpacity testID={'tile-up-' + item.key} disabled={first} accessibilityRole="button" accessibilityState={{ disabled: first }} accessibilityLabel={'Move ' + item.label + ' up'} style={staticStyles.h17} onPress={() => save(moveTile(keys, prefs, { key: item.key, by: -1 }))}>
                      <Icon name="arrow-up" size={20} color={first ? colors.textDisabled : colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity testID={'tile-down-' + item.key} disabled={last} accessibilityRole="button" accessibilityState={{ disabled: last }} accessibilityLabel={'Move ' + item.label + ' down'} style={staticStyles.h17} onPress={() => save(moveTile(keys, prefs, { key: item.key, by: 1 }))}>
                      <Icon name="arrow-down" size={20} color={last ? colors.textDisabled : colors.textSecondary} />
                    </TouchableOpacity>
                    {item.key !== 'settings' && !item.widget && (
                      <TouchableOpacity testID={'tile-fav-' + item.key} accessibilityRole="button" accessibilityState={{ selected: favoriteSet.has(item.key) }} accessibilityLabel={(favoriteSet.has(item.key) ? 'Remove from favorites: ' : 'Add to favorites: ') + item.label} style={staticStyles.h17} onPress={() => save(toggleFavoriteTile(prefs, item.key))}>
                        <Icon name="star" size={20} color={favoriteSet.has(item.key) ? colors.primary : colors.textMuted} />
                      </TouchableOpacity>
                    )}
                    {item.key !== 'settings' && !item.widget && (
                      <TouchableOpacity testID={'tile-toggle-' + item.key} accessibilityRole="button" accessibilityLabel={(hiddenSet.has(item.key) ? 'Show ' : 'Hide ') + item.label} style={staticStyles.h17} onPress={() => save(toggleTile(prefs, item.key))}>
                        <Icon name={hiddenSet.has(item.key) ? 'eye-off' : 'eye'} size={20} color={hiddenSet.has(item.key) ? colors.textMuted : colors.primary} />
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </View>
        {!focus && (
          <TouchableOpacity testID="home-customize" onPress={() => setEditing((v) => !v)} accessibilityRole="button" accessibilityLabel={editing ? 'Done customizing your home screen' : 'Customize this screen'} accessibilityState={{ expanded: editing }} style={staticStyles.h10}>
            <Text style={[staticStyles.h11, { color: colors.primary }]}>{editing ? 'Done' : 'Customize this screen'}</Text>
          </TouchableOpacity>
        )}
        {editing && <Text style={[staticStyles.h12, { color: colors.textMuted }]}>Hold a tile and slide it over another to move it, or use the arrows. The star puts a tool on Home; the eye hides or shows it.</Text>}
        {/* Adding, editing and removing widgets is part of customizing; the widgets themselves are the tiles above. */}
        {editing && <HomeShortcutsCard navigation={navigation} />}
        {(colorful || focus) && <Text style={[staticStyles.h13, { color: colors.textMuted }]} testID="home-privacy-note">
          {activeRemoteTextModelId
            ? 'A remote model is active. Messages you send with it go to its server.'
            : 'Your chats stay on this device unless you use a remote model or an online tool.'}
        </Text>}
      </ScrollView>
      <LoadModelSheet visible={loadOpen} onClose={() => setLoadOpen(false)}
        onBrowse={(tab) => navigation.navigate('ModelsTab', tab ? { initialTab: tab } : undefined)}
        onAddServer={() => navigation.getParent()?.navigate('RemoteServers')} />
    </SafeAreaView>
  );
};

const staticStyles = StyleSheet.create({
  h1: { flex: 1 },
  h2: { fontWeight: '400' },
  h3: { marginTop: SPACING.xs + SPACING.xxs },
  h4: { flexWrap: 'wrap' },
  h5: { alignItems: 'center', borderWidth: 1 },
  tilePress: { flex: 1, alignSelf: 'stretch', alignItems: 'center' },
  h6: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  h7: { fontWeight: '400' },
  h8: { marginTop: SPACING.xs },
  h9: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + SPACING.xxs },
  h10: { alignSelf: 'center', marginTop: SPACING.md + SPACING.xxs, minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.md },
  h17: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  h11: { fontWeight: '400' },
  h12: { textAlign: 'center', marginTop: SPACING.xs },
  h13: { marginTop: SPACING.lg + SPACING.xs, textAlign: 'center' },
  h14: { paddingBottom: SPACING.xxl + SPACING.md },
  lifted: { transform: [{ scale: 1.03 }], opacity: 0.8 },
  h15: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48 },
  h16: { ...TYPOGRAPHY.meta, marginTop: SPACING.xxs },
});
