import { useLatest } from '../hooks/useLatest';
import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  Platform,
  InteractionManager,
  Alert, Modal,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AttachStep, useSpotlightTour } from 'react-native-spotlight-tour';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { consumePendingSpotlight } from '../components/onboarding/spotlightState';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING , FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';
import { useProjectStore } from '../stores';
import { isHiddenAgent, useAgentStore } from '../stores/agentStore';
import { ChipPicker } from '../components/GenerationSettingsModal/ChatPickers';
import { RootStackParamList } from '../navigation/types';
import { ProjectPinGate } from '../components/ProjectPinGate';
import { ConfigurationCheckpoints } from '../components/ConfigurationCheckpoints';
import { projectSettings } from '../configuration/checkpoints';
import { FolderPicker } from '../components/FolderPicker';
import { ProjectIconPicker } from '../components/ProjectIconPicker';
import { protectProject, permanentlyUnprotectProject } from '../stores/protectedProjectStorage';
import { PROJECT_TYPES, isStarterAgent, isStarterInstructions, projectType, type ProjectKind } from '../projects/projectTypes';
import { TOOL_PRESETS, toolPresetOf } from '../projects/toolPreset';
import { ProjectChatOverrideFields } from '../projects/ProjectChatOverrideFields';
import { normalizeProjectChatOverrides } from '../projects/projectChatOverrides';
import { whatToTry } from '../utils/whatToTry';
import { projectSaveFields, saveProjectFlow, type ProjectFormData } from './projectSave';
import { useProjectSetupRetry } from './useProjectSetupRetry';
import { ProjectSetupRetryNotice } from './ProjectSetupRetryNotice';
import { confirmDiscard, useUnsaved } from '../shell/unsavedChanges';
import { scrim } from '../design/hues';
import { ConnectButton } from '../connect/ConnectButton';

const BACKGROUNDCOLOR_RGBA_0_0_0_0_5 = scrim(0.5);
const uiStyles = StyleSheet.create({
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  settingLabel: { flex: 1, marginBottom: 0 },
  protectSection: { marginTop: SPACING.lg + SPACING.xs, gap: SPACING.sm },
  protectToggle: { minHeight: SIZES.touchTarget, justifyContent: 'center', padding: SPACING.md, borderRadius: 10 },
  bordered: { borderWidth: 1 },
  optionText: { fontWeight: '400' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: SPACING.xl, backgroundColor: BACKGROUNDCOLOR_RGBA_0_0_0_0_5 },
  modalCard: { borderRadius: 14, padding: SPACING.lg + SPACING.xs, gap: SPACING.md + SPACING.xxs },
  modalTitle: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  pinInput: { padding: SPACING.md, borderRadius: 8 },
  confirmButton: { minHeight: SIZES.touchTarget, justifyContent: 'center', padding: SPACING.md, borderRadius: 9 },
  confirmText: { textAlign: 'center' },
  modalCancel: { minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  cancelText: { textAlign: 'center' },
});

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'ProjectEdit'>;
type RouteProps = RouteProp<RootStackParamList, 'ProjectEdit'>;

interface ProjectDraftState { kind: ProjectKind; parentId?: string; formData: ProjectFormData }

/** The state the form opens with, and the baseline for the unsaved-changes check. */
function projectInitialState(existingProject: any, parentIdParam?: string): ProjectDraftState {
  const defaults: ProjectFormData = { name: '', description: '', iconName: '', iconImage: '', systemPrompt: '', allowLearningActivities: true, shareDocumentsWithChildren: false, shareContentWithParent: false, defaultAgentId: '', answerLength: 'normal', chatOverrides: {}, toolPreset: 'act' };
  if (!existingProject) return { kind: 'general', parentId: parentIdParam, formData: defaults };
  return {
    kind: existingProject.kind ?? 'general',
    parentId: existingProject.parentId,
    formData: { ...defaults, name: existingProject.name ?? '', description: existingProject.description ?? '', iconName: existingProject.iconName ?? '', iconImage: existingProject.iconImage ?? '', systemPrompt: existingProject.systemPrompt ?? '',
      allowLearningActivities: existingProject.allowLearningActivities !== false, shareDocumentsWithChildren: existingProject.shareDocumentsWithChildren !== false,
      shareContentWithParent: !!existingProject.parentId && existingProject.shareContentWithParent !== false, defaultAgentId: existingProject.defaultAgentId ?? '',
      answerLength: existingProject.answerLength ?? 'normal', chatOverrides: normalizeProjectChatOverrides(existingProject.chatOverrides) ?? {}, toolPreset: toolPresetOf(existingProject.toolPreset) },
  };
}
const projectDraftSnapshot = (state: ProjectDraftState) => JSON.stringify({ kind: state.kind, parentId: state.parentId ?? '', formData: { ...state.formData, chatOverrides: normalizeProjectChatOverrides(state.formData.chatOverrides) ?? {} } });
const draftLabel = (name: string, fallback: string) => name.trim() || fallback;
const editorKey = (prefix: string, id?: string) => `${prefix}:${id ?? 'new'}`;
const projectFallbackLabel = (existing: any) => (existing ? 'Project' : 'New project');
const saveButtonLabel = (busy: boolean): string => (busy ? 'Saving…' : 'Save');
const saveButtonAccessibility = (setup: unknown | null): string => (setup ? 'Retry project setup' : 'Save project');

export const ProjectEditScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const projectId = route.params?.projectId;
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [protectAction, setProtectAction] = useState<'protect' | 'unprotect' | null>(null);
  const [protectPin, setProtectPin] = useState('');
  const [protectPin2, setProtectPin2] = useState('');
  const [protectBusy, setProtectBusy] = useState(false);
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const { goTo } = useSpotlightTour();
  const { getProject, createProject, updateProject } = useProjectStore();
  const existingProject = projectId ? getProject(projectId) : null;

  // If user arrived here via onboarding spotlight flow, show name input spotlight
  // Mount-only: consumes the pending spotlight once. goTo is read through the ref so a new function each render cannot cancel the task.
  const mountGoTo = useLatest({ goTo });
  useEffect(() => {
    const pending = consumePendingSpotlight();
    if (pending !== null) {
      const task = InteractionManager.runAfterInteractions(() => mountGoTo.current.goTo(pending));
      return () => task.cancel();
    }
  }, [mountGoTo]);

  const agents = useAgentStore((s) => s.agents);
  const [initial] = useState(() => projectInitialState(existingProject, route.params?.parentId));
  const [kind, setKind] = useState<ProjectKind>(initial.kind);
  // The folder this project is inside (a new project can start inside one, from a folder's page).
  const [parentId, setParentId] = useState<string | undefined>(initial.parentId);
  const [formData, setFormData] = useState<ProjectFormData>(initial.formData);
  const baselineRef = useRef(projectDraftSnapshot(initial));
  const allowLeaveRef = useRef(false);
  const dirtyRef = useRef(false);
  const loadedProjectRef = useRef(existingProject);

  useEffect(() => {
    if (loadedProjectRef.current === existingProject) return;
    loadedProjectRef.current = existingProject;
    if (!existingProject) return;
    const loaded = projectInitialState(existingProject, route.params?.parentId);
    setKind(loaded.kind); setParentId(loaded.parentId); setFormData(loaded.formData);
    baselineRef.current = projectDraftSnapshot(loaded); allowLeaveRef.current = false;
  }, [existingProject]); // eslint-disable-line react-hooks/exhaustive-deps -- load when a project arrives, keep edits

  const unsavedId = editorKey('project-edit', projectId);
  const unsavedLabel = draftLabel(formData.name, projectFallbackLabel(existingProject));
  const dirty = projectDraftSnapshot({ kind, parentId, formData }) !== baselineRef.current;
  dirtyRef.current = dirty;

  useEffect(() => {
    if (dirty) useUnsaved.getState().markUnsaved(unsavedId, unsavedLabel); else useUnsaved.getState().clearUnsaved(unsavedId);
  }, [dirty, unsavedId, unsavedLabel]);
  useEffect(() => () => useUnsaved.getState().clearUnsaved(unsavedId), [unsavedId]);

  const leaveNow = () => { allowLeaveRef.current = true; useUnsaved.getState().clearUnsaved(unsavedId); navigation.goBack(); };
  const { setupState, setupBusy, finishSetup, createdProjectIdRef } = useProjectSetupRetry(kind, leaveNow);
  const leaveWithConfirm = () => {
    if (!dirtyRef.current) { leaveNow(); return; }
    confirmDiscard({ filter: (id) => id === unsavedId, action: 'Close', proceed: leaveNow });
  };
  useEffect(() => {
    const addListener = (navigation as any).addListener;
    if (typeof addListener !== 'function') return undefined;
    const unsubscribe = addListener.call(navigation, 'beforeRemove', (event: any) => {
      if (!dirtyRef.current || allowLeaveRef.current) return;
      event.preventDefault();
      confirmDiscard({ filter: (id) => id === unsavedId, action: 'Leave', proceed: () => {
        allowLeaveRef.current = true; useUnsaved.getState().clearUnsaved(unsavedId); navigation.dispatch(event.data.action);
      } });
    });
    return typeof unsubscribe === 'function' ? unsubscribe : undefined;
  }, [navigation, unsavedId]);

  const closeProtect = () => { setProtectAction(null); setProtectPin(''); setProtectPin2(''); };
  const protectToggleLabel = existingProject?.pinVerifier ? 'Permanently remove project protection' : 'Encrypt project settings with a PIN';
  const applyProjectProtection = async () => {
    if (!existingProject || !protectAction || protectBusy) return;
    if (!/^[0-9]{4,12}$/.test(protectPin)) { Alert.alert('PIN', 'Enter 4–12 digits.'); return; }
    if (protectAction === 'protect' && protectPin !== protectPin2) { Alert.alert('PIN', 'The two PINs do not match.'); return; }
    setProtectBusy(true);
    try {
      if (protectAction === 'protect') await protectProject(existingProject.id, protectPin);
      else await permanentlyUnprotectProject(existingProject.id, protectPin);
      setProtectPin(''); setProtectPin2(''); setProtectAction(null);
    } catch (e: any) { Alert.alert('Project protection', whatToTry(e)); }
    finally { setProtectBusy(false); }
  };

  const markClean = () => {
    baselineRef.current = projectDraftSnapshot({ kind, parentId, formData });
    dirtyRef.current = false;
    useUnsaved.getState().clearUnsaved(unsavedId);
  };
  const handleSave = () => {
    if (!formData.name.trim()) {
      setAlertState(showAlert('Error', 'Please enter a name for the project'));
      return;
    }
    saveProjectFlow({
      existingProjectId: existingProject?.id,
      createdProjectId: createdProjectIdRef.current,
      setupState,
      fields: projectSaveFields(formData, kind, parentId),
      createProject, updateProject, markClean, leaveNow,
      onCreated: (id) => { createdProjectIdRef.current = id; },
      retrySetup: (id) => { void finishSetup(id); },
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoid}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={leaveWithConfirm} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Cancel">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {existingProject ? 'Edit Project' : 'New Project'}
          </Text>
          <TouchableOpacity onPress={handleSave} disabled={setupBusy} style={styles.headerButton} accessibilityRole="button" accessibilityLabel={saveButtonAccessibility(setupState)} accessibilityState={{ disabled: setupBusy }}>
            <Text style={styles.saveText}>{saveButtonLabel(setupBusy)}</Text>
          </TouchableOpacity>
          <ConnectButton />
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={styles.contentContainer}
          keyboardShouldPersistTaps="handled"
        >
          {/* Name */}
          {existingProject?.course !== 'language' && (
            <>
              <Text style={styles.label}>Type</Text>
              <View style={styles.typeRow}>
                {PROJECT_TYPES.map((t) => (
                  <TouchableOpacity key={t.id} testID={`project-type-${t.id}`} accessibilityRole="button" accessibilityState={{ selected: kind === t.id }}
                    onPress={() => {
                      setKind(t.id);
                      // Starting instructions and agent follow the type, but never replace what the person wrote or chose.
                      setFormData((f) => ({
                        ...f,
                        systemPrompt: isStarterInstructions(f.systemPrompt) ? t.instructions : f.systemPrompt,
                        defaultAgentId: isStarterAgent(f.defaultAgentId) ? (t.agentId ?? '') : f.defaultAgentId,
                      }));
                    }}
                    style={[styles.typeChip, kind === t.id && styles.typeChipOn]}>
                    <Icon name={t.icon} size={16} color={kind === t.id ? colors.background : colors.textSecondary} />
                    <Text style={kind === t.id ? styles.typeChipTextOn : styles.typeChipText}>{t.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.hint}>{projectType(kind).hint}</Text>
            </>
          )}
          {existingProject?.course !== 'language' && (
            <>
              <Text style={styles.label}>Inside folder</Text>
              <FolderPicker projectId={projectId} value={parentId} onChange={setParentId} />
              <Text style={styles.hint}>Folder documents are available to nested projects only when that folder allows sharing below.</Text>
            </>
          )}
          <Text style={styles.label}>Name *</Text>
          <AttachStep index={8} fill>
            <TextInput
              style={styles.input}
              value={formData.name}
              onChangeText={(text) => setFormData({ ...formData, name: text })}
              placeholder="e.g., Spanish Learning, Code Review"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Project name"
            />
          </AttachStep>

          {/* Description */}
          <Text style={styles.label}>Description</Text>
          <TextInput
            style={styles.input}
            value={formData.description}
            onChangeText={(text) => setFormData({ ...formData, description: text })}
            placeholder="Brief description of this project"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Project description"
          />

          <ProjectIconPicker value={formData.iconName} onChange={(iconName) => setFormData((f) => ({ ...f, iconName }))}
            image={formData.iconImage} onImageChange={(iconImage) => setFormData((f) => ({ ...f, iconImage }))} />

          {/* System Prompt */}
          <Text style={styles.label}>Project notes (optional)</Text>
          <Text style={styles.hint}>
            Extra context for chats in this project. It is added under the instructions of the chat's agent. Pick the agent new chats start with below.
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={formData.systemPrompt}
            onChangeText={(text) => setFormData({ ...formData, systemPrompt: text })}
            placeholder="Enter the instructions or context for the AI…"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Project notes"
            multiline
            textAlignVertical="top"
          />

          <Text style={styles.tip}>
            Tip: Be specific about what you want the AI to do, how it should respond, and any context it needs.
          </Text>

          <ChipPicker
            title="Agent for new chats in this project"
            active={formData.defaultAgentId}
            options={[{ id: '', label: 'Ask each time' }, ...agents.filter((a) => !isHiddenAgent(a) || a.id === formData.defaultAgentId).map((a) => ({ id: a.id, label: a.name }))]}
            onChoose={(id) => setFormData((f) => ({ ...f, defaultAgentId: id }))}
          />
          <ChipPicker
            title="Answer length in this project"
            active={formData.answerLength}
            options={[{ id: 'normal', label: 'Normal' }, { id: 'short', label: 'Short (about 250 words)' }]}
            onChoose={(id) => setFormData((f) => ({ ...f, answerLength: id as 'short' | 'normal' }))}
          />
          <Text style={styles.label}>Chat settings for this project</Text>
          <Text style={styles.hint}>Override the normal chat settings for every chat in this project. For long tasks such as writing a book, set the answer style to Detailed and the reply length to Auto or 8K. Low battery and phone-call limits still apply.</Text>
          <ProjectChatOverrideFields value={formData.chatOverrides} onChange={(patch) => setFormData((f) => ({ ...f, chatOverrides: { ...f.chatOverrides, ...patch } }))} />

          <Text style={styles.label}>Tool preset</Text>
          <Text style={styles.hint}>Choose what tools the AI may use in chats in this project. Each call that changes something still asks for your yes first.</Text>
          <View style={styles.typeRow}>
            {TOOL_PRESETS.map((t) => (
              <TouchableOpacity
                key={t.id}
                testID={`project-preset-${t.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected: formData.toolPreset === t.id }}
                onPress={() => setFormData((f) => ({ ...f, toolPreset: t.id }))}
                style={[styles.typeChip, formData.toolPreset === t.id && styles.typeChipOn]}
              >
                <Icon name={t.icon} size={16} color={formData.toolPreset === t.id ? colors.background : colors.textSecondary} />
                <Text style={formData.toolPreset === t.id ? styles.typeChipTextOn : styles.typeChipText}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.hint} testID="project-preset-description">{TOOL_PRESETS.find((t) => t.id === formData.toolPreset)?.description}</Text>

          <Text style={styles.label}>Learning activities</Text>
          <Text style={styles.hint}>Allow Atlantis to suggest learning games, quizzes or podcasts based on this project's material. On by default; turn it off for writing-only projects. Offline arcade games are in Emergency mode.</Text>
          <View style={uiStyles.settingRow}>
            <Text style={[styles.label, uiStyles.settingLabel]}>Allow project-based learning activities</Text>
            <Switch accessibilityLabel="Allow project-based learning activities" value={formData.allowLearningActivities} onValueChange={value => setFormData(current => ({ ...current, allowLearningActivities: value }))}
              trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={formData.allowLearningActivities ? colors.primary : colors.textMuted} />
          </View>

          <Text style={styles.label}>Project knowledge sharing</Text>
          <Text style={styles.hint}>Let projects nested anywhere below this one search its documents. This setting controls access to this project's documents.</Text>
          <View style={uiStyles.settingRow}>
            <Text style={[styles.label, uiStyles.settingLabel]}>Share documents with nested projects</Text>
            <Switch accessibilityLabel="Share documents with nested projects" testID="project-share-documents-with-children" value={formData.shareDocumentsWithChildren} onValueChange={value => setFormData(current => ({ ...current, shareDocumentsWithChildren: value }))}
              trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={formData.shareDocumentsWithChildren ? colors.primary : colors.textMuted} />
          </View>

          {!!parentId && <>
            <Text style={styles.label}>Parent folder access</Text>
            <Text style={styles.hint}>Allow folder-level writing actions to use this project's files and chats. This does not change who can open this project.</Text>
            <View style={uiStyles.settingRow}>
              <Text style={[styles.label, uiStyles.settingLabel]}>Share project content with parent folder</Text>
              <Switch accessibilityLabel="Share project content with parent folder" testID="project-share-content-with-parent" value={formData.shareContentWithParent} onValueChange={value => setFormData(current => ({ ...current, shareContentWithParent: value }))}
                trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={formData.shareContentWithParent ? colors.primary : colors.textMuted} />
            </View>
          </>}

          {existingProject && !existingProject.pinVerifier && <ConfigurationCheckpoints history={existingProject.configurationHistory} readSaved={() => projectSettings(existingProject)} save={configurationHistory => updateProject(existingProject.id, { configurationHistory })} restore={saved => { updateProject(existingProject.id, projectSettings({ ...existingProject, ...saved, ...Object.fromEntries(Object.keys(projectSettings(existingProject)).filter(k => !(k in saved)).map(k => [k, undefined])) })); leaveNow(); }} />}
          {existingProject && <View style={uiStyles.protectSection}>
            <Text style={styles.label}>Project encryption</Text>
            <Text style={styles.hint}>Opt-in only. Encrypts this project's settings, notes and documents (text and search index) with its own Android Keystore key and your PIN. Chats and saved study results stay outside the lock, so a project with chats or saved study results cannot be protected, and Study, research and chats are off for protected projects.</Text>
            <TouchableOpacity
              onPress={() => { setProtectAction(existingProject.pinVerifier ? 'unprotect' : 'protect'); setProtectPin(''); setProtectPin2(''); }}
              disabled={protectBusy}
              accessibilityRole="button"
              accessibilityState={{ disabled: protectBusy }}
              accessibilityLabel={protectToggleLabel}
              style={[uiStyles.protectToggle, { backgroundColor: colors.surface }, uiStyles.bordered, { borderColor: colors.border }]}
            >
              <Text style={[{ color: colors.text }, uiStyles.optionText]}>{protectToggleLabel}</Text>
            </TouchableOpacity>
          </View>}

          <ProjectSetupRetryNotice state={setupState} busy={setupBusy} onRetry={handleSave} />

          <View style={styles.bottomPadding} />
        </ScrollView>
      </KeyboardAvoidingView>
      {!!projectId && <ProjectPinGate projectId={projectId} />}
      <Modal visible={protectAction !== null} animationType="fade" transparent onRequestClose={closeProtect}>
        <View style={uiStyles.modalBackdrop}>
          <View style={[{ backgroundColor: colors.surface }, uiStyles.modalCard]} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={[{ color: colors.text }, uiStyles.modalTitle]}>{protectAction === 'protect' ? 'Protect project settings' : 'Permanently unprotect project'}</Text>
            <Text style={{ color: colors.textSecondary }}>{protectAction === 'protect' ? 'Choose a PIN; the same PIN may be used for other projects or chats.' : 'Enter the current PIN to decrypt and save these project settings normally.'}</Text>
            <TextInput value={protectPin} onChangeText={v => setProtectPin(v.replace(/\D/g,'').slice(0,12))} secureTextEntry keyboardType="number-pad" placeholder="4–12 digits" placeholderTextColor={colors.textMuted} accessibilityLabel="Project PIN" style={[uiStyles.bordered, { borderColor: colors.border }, uiStyles.pinInput, { color: colors.text }]} />
            {protectAction === 'protect' && <TextInput value={protectPin2} onChangeText={v => setProtectPin2(v.replace(/\D/g,'').slice(0,12))} secureTextEntry keyboardType="number-pad" placeholder="Type the PIN again" placeholderTextColor={colors.textMuted} accessibilityLabel="Repeat project PIN" style={[uiStyles.bordered, { borderColor: colors.border }, uiStyles.pinInput, { color: colors.text }]} />}
            <TouchableOpacity disabled={protectBusy} onPress={applyProjectProtection} accessibilityRole="button" accessibilityLabel={protectBusy ? 'Working' : 'Confirm PIN'} accessibilityState={{ disabled: protectBusy }} style={[uiStyles.confirmButton, { backgroundColor: colors.primary }]}><Text style={[uiStyles.confirmText, { color: colors.onPrimary }]}>{protectBusy ? 'Working…' : 'Confirm'}</Text></TouchableOpacity>
            <TouchableOpacity onPress={closeProtect} disabled={protectBusy} accessibilityRole="button" accessibilityLabel="Cancel PIN" accessibilityState={{ disabled: protectBusy }} style={uiStyles.modalCancel}><Text style={[{ color: colors.text }, uiStyles.cancelText]}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  typeRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm, marginBottom: SPACING.xs },
  typeChip: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: SPACING.xs,
    minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: 18, borderWidth: 1, borderColor: colors.border,
  },
  typeChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  typeChipText: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  typeChipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardAvoid: {
    flex: 1,
  },
  header: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.small,
    zIndex: 1,
  },
  headerButton: {
    minWidth: 64,
    minHeight: SIZES.touchTarget,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: SPACING.xs,
  },
  cancelText: {
    ...TYPOGRAPHY.body,
    color: colors.textMuted,
  },
  headerTitle: {
    ...TYPOGRAPHY.h2,
    fontWeight: '400' as const,
    color: colors.text,
  },
  saveText: {
    ...TYPOGRAPHY.body,
    color: colors.primary,
    fontWeight: '400' as const,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: SPACING.lg,
    paddingBottom: 100,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: colors.text,
    marginBottom: SPACING.sm,
    marginTop: SPACING.lg,
    textTransform: 'uppercase' as const,
  },
  hint: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
    marginBottom: SPACING.sm,
  },
  input: {
    ...TYPOGRAPHY.body,
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: SPACING.md,
    color: colors.text,
  },
  textArea: {
    minHeight: 180,
    maxHeight: 280,
    textAlignVertical: 'top' as const,
  },
  tip: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
    marginTop: SPACING.md,
    lineHeight: 18,
  },
  bottomPadding: {
    height: SPACING.xxl,
  },
});
