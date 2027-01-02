import React, { useState, useEffect, useRef } from 'react';
import { uniqueName } from '../utils/uniqueName';
import { useWideLayout } from '../hooks/useWideLayout';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { isPal, useAgentStore } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { SliderSetting } from '../components/SliderSetting';
import { ModelChips } from '../components/ModelChips';
import { ProjectChips } from '../components/ProjectChips';
import { VoiceProfileChips } from '../components/VoiceProfileChips';
import { AgentWorkbench } from '../components/AgentWorkbench';
import { Switch } from 'react-native';
import { canonicalizeToolIds } from '../services/tools/chatTools';
import { AgentSkillsSection, AgentToolsSection } from '../agents/AgentEditorPickers';
import { AgentModelFallbackNotice, AgentRoleHelp, DeleteAgentSection, SpecialistToggle } from '../agents/AgentEditorExtras';
import { AgentPortraitEditor, type AgentPortraitValues } from '../agents/AgentPortraitEditor';
import { AgentTemplatePicker } from '../agents/AgentTemplatePicker';
import { templateForm, type AgentTemplate } from '../agents/agentTemplates';
import { confirmDiscard, useUnsaved } from '../shell/unsavedChanges';

const PAL_PROFILE_FIELDS: Array<{ key: 'age' | 'occupation' | 'origin' | 'appearance'; label: string; placeholder: string }> = [
  { key: 'age', label: 'Age or generation', placeholder: 'e.g. 26, mid-30s' }, { key: 'occupation', label: 'Occupation', placeholder: 'e.g. sports coach, chef' },
  { key: 'origin', label: 'Where they are from', placeholder: 'e.g. Texas, London, online friend' }, { key: 'appearance', label: 'Appearance / other notes', placeholder: 'e.g. tall, dark hair, athletic' },
];

function buildAdvFields(adv: { consultable: boolean; custom: boolean; temperature: number; topP: number; maxTokens: number; repeatPenalty: number; contextLength: number; toolsCustom: boolean; tools: string[]; modelId: string; voiceProfileId: string; projectId: string; skills: string[]; hidden: boolean }) {
  return {
    temperature: adv.custom ? adv.temperature : undefined,
    topP: adv.custom ? adv.topP : undefined,
    maxTokens: adv.custom ? adv.maxTokens : undefined,
    repeatPenalty: adv.custom ? adv.repeatPenalty : undefined,
    contextLength: adv.custom ? adv.contextLength : undefined,
    enabledTools: adv.toolsCustom ? canonicalizeToolIds(adv.tools) : undefined,
    consultable: adv.consultable ? undefined : false,
    modelId: adv.modelId || undefined,
    voiceProfileId: adv.voiceProfileId || undefined,
    projectId: adv.projectId || undefined,
    skills: adv.skills.length ? adv.skills : undefined,
    hidden: adv.hidden ? true : undefined,
  };
}

function loadPalProfile(src?: { age?: string; occupation?: string; origin?: string; appearance?: string }) {
  return { age: src?.age ?? '', occupation: src?.occupation ?? '', origin: src?.origin ?? '', appearance: src?.appearance ?? '' };
}

function buildPalProfile(kind: string, p: Record<string, string>) {
  if (kind !== 'pal') return undefined;
  const r: Record<string, string | undefined> = {};
  for (const k of ['age', 'occupation', 'origin', 'appearance']) r[k] = p[k]?.trim() || undefined;
  return r as { age?: string; occupation?: string; origin?: string; appearance?: string };
}
function PalSection({ kind, profile, onChange, styles, colors }: { kind: string; profile: Record<string, string>; onChange: (p: any) => void; styles: any; colors: any }) {
  if (kind !== 'pal') return null;
  return <PalProfileFields profile={profile} onChange={onChange} styles={styles} colors={colors} />;
}
/** One themed switch, matching the switches in Tools and Project settings. */
function SettingSwitch({ label, value, onValueChange, colors, testID }: { label: string; value: boolean; onValueChange: (v: boolean) => void; colors: any; testID?: string }) {
  return <Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} testID={testID} trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={value ? colors.primary : colors.textMuted} />;
}
function PalProfileFields({ profile, onChange, styles, colors }: { profile: Record<string, string>; onChange: (p: any) => void; styles: any; colors: any }) {
  return (
    <>
      <Text style={styles.label}>Character profile</Text>
      <Text style={styles.hint}>Optional facts about this pal. Leave blank anything that is not relevant.</Text>
      {PAL_PROFILE_FIELDS.map(({ key, label, placeholder }) => (
        <View key={key}>
          <Text style={styles.hint}>{label}</Text>
          <TextInput style={styles.input} value={profile[key] ?? ''} onChangeText={(v) => onChange((p: any) => ({ ...p, [key]: v }))} placeholder={placeholder} placeholderTextColor={colors.textMuted} accessibilityLabel={label} />
        </View>
      ))}
    </>
  );
}

const fmtK = (v: number) => (v >= 1024 ? `${(v / 1024).toFixed(v % 1024 ? 1 : 0)}K` : String(v));
import { RootStackParamList } from '../navigation/types';
import { ConnectButton } from '../connect/ConnectButton';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'AgentEdit'>;
type RouteProps = RouteProp<RootStackParamList, 'AgentEdit'>;

type AgentFormData = { name: string; description: string; systemPrompt: string };
type PalProfileValues = { age: string; occupation: string; origin: string; appearance: string };
interface AgentDraftState { kind: 'agent' | 'pal'; formData: AgentFormData; palProfile: PalProfileValues; portrait: AgentPortraitValues; adv: ReturnType<typeof defaultAgentAdv> }

function defaultAgentAdv(g: any) {
  return {
    consultable: true, custom: false, temperature: g?.temperature ?? 0.7, topP: g?.topP ?? 0.95, maxTokens: g?.maxTokens ?? 512,
    repeatPenalty: g?.repeatPenalty ?? 1.1, contextLength: g?.contextLength ?? 2048, toolsCustom: false, modelId: '', voiceProfileId: '', projectId: '',
    tools: canonicalizeToolIds((g?.enabledTools as string[]) ?? ['search_knowledge_base']), skills: [] as string[], hidden: false,
  };
}

/** The state the form opens with, and the baseline for the unsaved-changes check. */
function agentInitialState(existingProject: any, requestedKind: 'agent' | 'pal' | undefined, g: any): AgentDraftState {
  const base = defaultAgentAdv(g);
  if (!existingProject) return { kind: requestedKind ?? 'agent', formData: { name: '', description: '', systemPrompt: '' }, palProfile: { age: '', occupation: '', origin: '', appearance: '' }, portrait: {}, adv: base };
  const a: any = existingProject;
  const custom = ['temperature', 'topP', 'maxTokens', 'repeatPenalty', 'contextLength'].some((k) => typeof a[k] === 'number');
  return {
    kind: isPal(existingProject) ? 'pal' : 'agent',
    formData: { name: a.name ?? '', description: a.description ?? '', systemPrompt: a.systemPrompt ?? '' },
    palProfile: loadPalProfile(a.palProfile),
    portrait: { portraitId: a.portraitId, portraitUri: a.portraitUri, portraitStyle: a.portraitStyle, favorite: a.favorite },
    adv: { ...base, consultable: a.consultable !== false, custom, temperature: a.temperature ?? base.temperature, topP: a.topP ?? base.topP,
      maxTokens: a.maxTokens ?? base.maxTokens, repeatPenalty: a.repeatPenalty ?? base.repeatPenalty, contextLength: a.contextLength ?? base.contextLength,
      toolsCustom: Array.isArray(a.enabledTools), modelId: a.modelId ?? '', voiceProfileId: a.voiceProfileId ?? '', projectId: a.projectId ?? '',
      tools: Array.isArray(a.enabledTools) ? canonicalizeToolIds(a.enabledTools) : base.tools, skills: Array.isArray(a.skills) ? [...a.skills] : [], hidden: a.hidden === true },
  };
}
const agentDraftSnapshot = (state: AgentDraftState) => JSON.stringify(state);
const draftLabel = (name: string, fallback: string) => name.trim() || fallback;
const editorKey = (prefix: string, id?: string) => `${prefix}:${id ?? 'new'}`;
const agentKindFallback = (kind: string) => (kind === 'pal' ? 'New pal' : 'New agent');

interface TemplateSetters {
  setKind: (kind: 'agent' | 'pal') => void;
  setFormData: (data: { name: string; description: string; systemPrompt: string }) => void;
  setAdv: (updater: (previous: any) => any) => void;
}

/** Fills the New agent form from a template. Kept out of the screen component so its branch count stays low. */
function applyTemplateToForm(template: AgentTemplate, setters: TemplateSetters): void {
  setters.setKind('agent');
  setters.setFormData(templateForm(template, []).formData);
  setters.setAdv((p) => {
    const filled = templateForm(template, p.tools);
    const temp = typeof template.temperature === 'number' ? { custom: true, temperature: template.temperature } : {};
    return { ...p, skills: filled.skills, toolsCustom: filled.toolsCustom, tools: canonicalizeToolIds(filled.tools), ...temp };
  });
}

const NewAgentTemplates: React.FC<{ existing: boolean; kind: string; onPick: (template: AgentTemplate) => void }> = ({ existing, kind, onPick }) => (
  !existing && kind === 'agent' ? <AgentTemplatePicker onPick={onPick} /> : null
);

export const AgentEditScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const agentId = route.params?.agentId;
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const { colors } = useTheme();
  const wide = useWideLayout();
  const styles = useThemedStyles(createStyles);

  const { getAgent, createAgent, updateAgent, setActiveAgent } = useAgentStore();
  const existingProject = agentId ? getAgent(agentId) : null;
  const g = useAppStore.getState().settings as any;
  const [initial] = useState(() => agentInitialState(existingProject, route.params?.kind, g));
  const [kind, setKind] = useState<'agent' | 'pal'>(initial.kind);
  const [formData, setFormData] = useState<AgentFormData>(initial.formData);
  const [palProfile, setPalProfile] = useState<PalProfileValues>(initial.palProfile);
  const [portrait, setPortrait] = useState<AgentPortraitValues>(initial.portrait);
  const [adv, setAdv] = useState(initial.adv);
  const baselineRef = useRef(agentDraftSnapshot(initial));
  const allowLeaveRef = useRef(false);
  const dirtyRef = useRef(false);
  const loadedAgentIdRef = useRef(agentId);

  useEffect(() => {
    if (loadedAgentIdRef.current === agentId) return;
    loadedAgentIdRef.current = agentId;
    const loaded = agentInitialState(existingProject, route.params?.kind, useAppStore.getState().settings as any);
    setKind(loaded.kind); setFormData(loaded.formData); setPalProfile(loaded.palProfile); setPortrait(loaded.portrait); setAdv(loaded.adv);
    baselineRef.current = agentDraftSnapshot(loaded);
    allowLeaveRef.current = false;
  }, [agentId]); // eslint-disable-line react-hooks/exhaustive-deps -- load once per agent, keep unsaved edits

  const advFields = () => buildAdvFields(adv);
  const unsavedId = editorKey('agent-edit', agentId);
  const unsavedLabel = draftLabel(formData.name, agentKindFallback(kind));
  const dirty = agentDraftSnapshot({ kind, formData, palProfile, portrait, adv }) !== baselineRef.current;
  dirtyRef.current = dirty;

  useEffect(() => {
    if (dirty) useUnsaved.getState().markUnsaved(unsavedId, unsavedLabel); else useUnsaved.getState().clearUnsaved(unsavedId);
  }, [dirty, unsavedId, unsavedLabel]);
  useEffect(() => () => useUnsaved.getState().clearUnsaved(unsavedId), [unsavedId]);

  const leaveNow = () => { allowLeaveRef.current = true; useUnsaved.getState().clearUnsaved(unsavedId); navigation.goBack(); };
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

  const handleSave = () => {
    if (!formData.name.trim()) {
      setAlertState(showAlert('Error', 'Please enter a name for the agent'));
      return;
    }

    if (!formData.systemPrompt.trim()) {
      setAlertState(showAlert('Error', 'Please enter a system prompt'));
      return;
    }
    const palProfileData = buildPalProfile(kind, palProfile);
    if (existingProject) {
      updateAgent(existingProject.id, {
        name: formData.name.trim(),
        description: formData.description.trim(),
        systemPrompt: formData.systemPrompt.trim(),
        kind,
        palProfile: palProfileData,
        ...portrait,
        ...advFields(),
      });
      if (useAgentStore.getState().activeAgentId === existingProject.id) setActiveAgent(existingProject.id);
    } else {
      const created = createAgent({
        name: uniqueName(formData.name.trim(), (useAgentStore.getState().agents ?? []).map((a) => a.name)),
        description: formData.description.trim(),
        systemPrompt: formData.systemPrompt.trim(),
        kind,
        palProfile: palProfileData,
        ...portrait,
        ...advFields(),
      });
      setActiveAgent(created.id);
    }
    leaveNow();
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
            {`${existingProject ? 'Edit' : 'New'} ${kind === 'pal' ? 'pal' : 'agent'}`}
          </Text>
          <TouchableOpacity onPress={handleSave} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Save agent">
            <Text style={styles.saveText}>Save</Text>
          </TouchableOpacity>
          <ConnectButton />
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={[styles.contentContainer, wide.column]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.label}>Type</Text>
          <View style={styles.kindRow}>
            {([['agent', 'Agent', 'Own instructions, thinking skills and outside tools'], ['pal', 'Pal', 'A character to talk or role-play with only']] as const).map(([k, name, hint]) => (
              <TouchableOpacity key={k} testID={`agent-kind-${k}`} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: kind === k }} onPress={() => setKind(k)} style={[styles.kindCard, kind === k && styles.kindCardOn]}>
                <Text style={styles.kindName}>{name}</Text>
                <Text style={styles.kindHint}>{hint}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <AgentRoleHelp />
          <NewAgentTemplates existing={!!existingProject} kind={kind} onPick={(template) => applyTemplateToForm(template, { setKind, setFormData, setAdv })} />
          <SpecialistToggle value={adv.hidden} onChange={(hidden) => setAdv((p) => ({ ...p, hidden }))} visible={kind === 'agent'} />

          {/* Name */}
          <Text style={styles.label}>Name *</Text>
          <TextInput
            style={styles.input}
            value={formData.name}
            onChangeText={(text) => setFormData({ ...formData, name: text })}
            placeholder="e.g., Atlantis Medic, Survival Guide, Tutor"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Agent name"
          />

          {/* Description */}
          <Text style={styles.label}>Description</Text>
          <TextInput
            style={styles.input}
            value={formData.description}
            onChangeText={(text) => setFormData({ ...formData, description: text })}
            placeholder="What this agent is for"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Agent description"
          />

          {/* Pal profile fields */}
          <PalSection kind={kind} profile={palProfile} onChange={setPalProfile} styles={styles} colors={colors} />

          <AgentPortraitEditor
            agent={{ id: existingProject?.id ?? 'new-agent', name: formData.name || 'New agent', kind, hidden: adv.hidden, description: formData.description, ...portrait }}
            onChange={(patch) => setPortrait((p) => ({ ...p, ...patch }))}
          />

          {/* System Prompt */}
          <Text style={styles.label}>System Prompt *</Text>
          <Text style={styles.hint}>
            These instructions are sent to the AI at the start of every chat while this agent is active.
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={formData.systemPrompt}
            onChangeText={(text) => setFormData({ ...formData, systemPrompt: text })}
            placeholder="Enter the instructions or context for the AI…"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="System prompt"
            multiline
            textAlignVertical="top"
          />

          <Text style={styles.tip}>
            Tip: Be specific about what you want the AI to do, how it should respond, and any context it needs.
          </Text>

          {/* Preferred model */}
          <Text style={styles.label}>Model</Text>
          <Text style={styles.hint}>Picking this agent switches to this model (loading takes a few seconds). Choose a downloaded model or a model on a connected remote server. "Current model" = don't switch.</Text>
          <ModelChips value={adv.modelId} onChange={(id) => setAdv((p) => ({ ...p, modelId: id }))} colors={colors} includeRemote />
          <AgentModelFallbackNotice agentId={agentId} />

          {/* Project folder whose documents this agent uses */}
          <Text style={styles.label}>Project folder</Text>
          <Text style={styles.hint}>New chats with this agent use this project's documents (for example a therapist with your therapy folder). A chat already in a project keeps its own.</Text>
          <ProjectChips value={adv.projectId} onChange={(id) => setAdv((p) => ({ ...p, projectId: id }))} colors={colors} testID="agent-project" />

          {/* Voice used to read this agent's answers aloud */}
          <Text style={styles.label}>Voice</Text>
          <Text style={styles.hint}>Answers from this agent are read aloud in this voice profile. Make profiles in Models → Voice.</Text>
          <VoiceProfileChips value={adv.voiceProfileId} onChange={(id) => setAdv((p) => ({ ...p, voiceProfileId: id }))} colors={colors} />

          {/* Per-agent model settings */}
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.label}>Custom model settings</Text>
              <Text style={styles.hint}>Off = use the global settings from Settings → Model settings.</Text>
            </View>
            <SettingSwitch label="Custom model settings" value={adv.custom} onValueChange={(v) => setAdv({ ...adv, custom: v })} colors={colors} />
          </View>
          {adv.custom && (
            <View>
              <SliderSetting label="Temperature" description="Lower = careful and consistent (good for medical). Higher = creative."
                value={adv.temperature} min={0} max={2} step={0.05} decimals={2}
                onChange={(v) => setAdv((p) => ({ ...p, temperature: v }))} />
              <SliderSetting label="Top P" description="Lower = sticks to the most likely words."
                value={adv.topP} min={0.05} max={1} step={0.05} decimals={2}
                onChange={(v) => setAdv((p) => ({ ...p, topP: v }))} />
              <SliderSetting label="Max tokens" description="Longest reply this agent may write."
                value={adv.maxTokens} min={64} max={8192} step={64} formatValue={fmtK}
                onChange={(v) => setAdv((p) => ({ ...p, maxTokens: v }))} />
              <SliderSetting label="Repeat penalty" description="Higher = repeats itself less."
                value={adv.repeatPenalty} min={1} max={2} step={0.05} decimals={2}
                onChange={(v) => setAdv((p) => ({ ...p, repeatPenalty: v }))} />
              <SliderSetting label="Context length" description="How much the agent can remember in one chat. Takes effect next time the model loads. More uses more memory."
                warning={adv.contextLength > 8192 ? 'High context uses a lot of RAM' : null}
                value={adv.contextLength} min={1024} max={32768} step={1024} formatValue={fmtK}
                onChange={(v) => setAdv((p) => ({ ...p, contextLength: v }))} />
            </View>
          )}

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.label}>Other agents can ask this one</Text>
              <Text style={styles.hint}>The assistant can put a question to this agent and pass on the answer. You are asked each time, and this agent sees only that question.</Text>
            </View>
            <SettingSwitch label="Other agents can ask this one" value={adv.consultable} onValueChange={(v) => setAdv({ ...adv, consultable: v })} colors={colors} testID="agent-consultable" />
          </View>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.label}>Custom tools</Text>
              <Text style={styles.hint}>Tools add abilities the model does not have by itself, such as web search or a calculator. Off = use the tools switched on in the chat's tools menu.</Text>
            </View>
            <SettingSwitch label="Custom tools" value={adv.toolsCustom} onValueChange={(v) => setAdv({ ...adv, toolsCustom: v })} colors={colors} />
          </View>
          {adv.toolsCustom && <AgentToolsSection tools={adv.tools} onChange={(tools) => setAdv((p) => ({ ...p, tools }))} />}
          <AgentSkillsSection skills={adv.skills} onChange={(skills) => setAdv((p) => ({ ...p, skills }))} visible={kind === 'agent'} />

          {existingProject && <><AgentWorkbench agentId={existingProject.id} onRestore={leaveNow} /><DeleteAgentSection agent={existingProject} onDeleted={leaveNow} /></>}

          <View style={styles.bottomPadding} />
        </ScrollView>
      </KeyboardAvoidingView>
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  kindRow: { flexDirection: 'row' as const, gap: SPACING.sm },
  kindCard: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: SPACING.md, minHeight: SIZES.touchTarget },
  kindCardOn: { borderColor: colors.primary, backgroundColor: colors.surface },
  kindName: { ...TYPOGRAPHY.body, color: colors.text, fontWeight: '400' as const },
  kindHint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: SPACING.xxs },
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
    minWidth: SIZES.touchTarget,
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
    color: colors.text,
    fontWeight: '400' as const,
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
    paddingBottom: SPACING.xxl * 3 + SPACING.xs,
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
  switchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: SPACING.md },
  switchText: { flex: 1, paddingRight: SPACING.md },
  bottomPadding: {
    height: SPACING.xxl,
  },
});
