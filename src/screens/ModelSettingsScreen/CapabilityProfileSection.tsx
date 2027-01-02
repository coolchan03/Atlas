import React, { useEffect } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles, useTheme } from '../../theme';
import { useAppStore } from '../../stores/appStore';
import { useRemoteServerStore } from '../../stores/remoteServerStore';
import {
  CAPABILITY_CHOICES, CAPABILITY_HELP, useModelCapabilityProfiles, resolveCapabilityProfile,
  type CapabilityBase, type CapabilityProfile, type CapabilityResolution, type StoredCapabilityProfile,
} from '../../services/models/modelCapability';
import { describePromptDiagnostics, usePromptDiagnostics } from '../../services/promptDiagnostics';
import { SPACING, TYPOGRAPHY } from '../../constants';
import type { ThemeColors } from '../../theme';

const BASES: ReadonlyArray<readonly [string, CapabilityBase]> = [['Limited base', 'limited'], ['Balanced base', 'balanced'], ['Expanded base', 'expanded']];

interface CustomFieldsProps {
  saved?: StoredCapabilityProfile;
  resolved: CapabilityResolution;
  onBase: (base: CapabilityBase) => void;
  onNumber: (field: 'maxTools' | 'contextBudget', text: string) => void;
}

const CustomFields: React.FC<CustomFieldsProps> = ({ saved, resolved, onBase, onNumber }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const selectedBase = saved?.base ?? 'balanced';
  const maxTools = saved?.maxTools !== undefined ? String(saved.maxTools) : '';
  const contextBudget = saved?.contextBudget !== undefined ? String(saved.contextBudget) : '';
  const effectiveTools = Number.isFinite(resolved.maxTools) ? resolved.maxTools : 'model default';
  return (
    <View style={styles.custom}>
      <View style={styles.choices}>
        {BASES.map(([label, base]) => {
          const selected = selectedBase === base;
          return (
            <TouchableOpacity
              key={base}
              testID={`capability-base-${base}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
              onPress={() => onBase(base)}
              style={[styles.choice, { borderColor: selected ? colors.primary : colors.border }, selected && { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.choiceText, { color: selected ? colors.background : colors.text }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Tool limit (empty uses the base limit)</Text>
      <TextInput
        testID="capability-max-tools"
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceLight }]}
        defaultValue={maxTools}
        keyboardType="number-pad"
        placeholder="For example 4"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Custom tool limit"
        onEndEditing={(e) => onNumber('maxTools', e.nativeEvent.text)}
      />
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Context budget in tokens (empty uses the model context)</Text>
      <TextInput
        testID="capability-context-budget"
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceLight }]}
        defaultValue={contextBudget}
        keyboardType="number-pad"
        placeholder="For example 4096"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Custom context budget"
        onEndEditing={(e) => onNumber('contextBudget', e.nativeEvent.text)}
      />
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        Effective now: up to {effectiveTools} tools, {resolved.contextBudget ?? 'model'} token budget, {resolved.toolAccess} tool access.
      </Text>
    </View>
  );
};

const DiagnosticsBlock: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const last = usePromptDiagnostics((s) => s.last);
  const sections = last?.sections.map((s) => `${s.label} ${s.chars}`).join(', ') || 'none';
  const merged = last && last.mergedSystems > 1 ? ` (${last.mergedSystems} merged)` : '';
  const summary = last ? `System messages: ${last.systemMessages}${merged}. Sections: ${sections}. Total: ${last.totalChars} characters. Content is never stored here.` : '';
  return (
    <View style={styles.diagnostics} testID="prompt-diagnostics">
      <Text style={[styles.title, { color: colors.text }]}>Last model request</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="prompt-diagnostics-summary">
        {describePromptDiagnostics(last)}
      </Text>
      {last ? <Text style={[styles.meta, { color: colors.textMuted }]} testID="prompt-diagnostics-details">{summary}</Text> : null}
    </View>
  );
};

/** Per-model capability choice plus private-data-safe prompt diagnostics. */
export const CapabilityProfileSection: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const activeModel = useAppStore((s) => s.downloadedModels.find((m) => m.id === s.activeModelId) ?? null);
  const remoteServerId = useRemoteServerStore((s) => s.activeServerId);
  const remoteModelId = useRemoteServerStore((s) => s.activeRemoteTextModelId);
  const profiles = useModelCapabilityProfiles((s) => s.profiles);
  const setProfile = useModelCapabilityProfiles((s) => s.setProfile);
  useEffect(() => { void useModelCapabilityProfiles.getState().hydrate(); }, []);

  const remoteActive = !!(remoteServerId && remoteModelId && !activeModel);
  const model = activeModel ?? (remoteActive && remoteModelId ? { id: remoteModelId, name: remoteModelId } : null);
  const key = model?.id ?? '';
  const saved = key ? profiles[key] : undefined;
  const resolved = resolveCapabilityProfile(model as never, remoteActive);
  const selectedProfile: CapabilityProfile | null = saved?.profile ?? null;

  const choose = (profile: CapabilityProfile | null) => {
    if (!key) return;
    if (profile === null) { void setProfile(key, null); return; }
    const base: CapabilityBase = profile === 'custom' ? (saved?.base ?? 'balanced') : profile;
    void setProfile(key, profile, { base });
  };
  const chooseBase = (base: CapabilityBase) => { if (key) void setProfile(key, selectedProfile ?? 'custom', { base }); };
  const setNumber = (field: 'maxTools' | 'contextBudget', text: string) => {
    if (!key || !text.trim()) return;
    const value = Number(text);
    if (!Number.isFinite(value)) return;
    const base = saved?.base ?? resolved.base;
    void setProfile(key, selectedProfile ?? 'custom', {
      base,
      ...(field === 'maxTools' ? { maxTools: value } : { contextBudget: value }),
    });
  };
  const isCustom = selectedProfile === 'custom';
  const help = CAPABILITY_HELP[selectedProfile ?? resolved.profile];

  return (
    <View style={styles.container} testID="capability-profile-section">
      <Text style={[styles.title, { color: colors.text }]}>Model capability profile</Text>
      <Text style={[styles.help, { color: colors.textMuted }]}>
        Choose how much instruction and how many tools this model gets. Use the result you see to adjust it.
      </Text>
      {model ? (
        <>
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-model">
            {model.name || model.id} · {resolved.label} · {resolved.source}
          </Text>
          <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Model capability profile">
            {CAPABILITY_CHOICES.map(([label, value]) => {
              const selected = value === null ? selectedProfile === null : selectedProfile === value;
              return (
                <TouchableOpacity
                  key={label}
                  testID={`capability-choice-${label.toLowerCase()}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${label} capability profile`}
                  onPress={() => choose(value)}
                  style={[styles.choice, { borderColor: selected ? colors.primary : colors.border }, selected && { backgroundColor: colors.primary }]}
                >
                  <Text style={[styles.choiceText, { color: selected ? colors.background : colors.text }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.help, { color: colors.textMuted }]}>{help}</Text>
          {isCustom ? (
            <CustomFields saved={saved} resolved={resolved} onBase={chooseBase} onNumber={setNumber} />
          ) : null}
        </>
      ) : (
        <Text style={[styles.meta, { color: colors.textMuted }]}>Choose a local or remote model to set its capability profile.</Text>
      )}
      <DiagnosticsBlock />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: { marginTop: SPACING.lg, paddingTop: SPACING.lg, borderTopWidth: 1, borderTopColor: colors.border, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  help: { ...TYPOGRAPHY.bodySmall, lineHeight: 18 },
  meta: { ...TYPOGRAPHY.meta },
  choices: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginTop: SPACING.xs },
  choice: { borderWidth: 1, borderRadius: 999, paddingHorizontal: SPACING.md, minHeight: 44, justifyContent: 'center' as const },
  choiceText: { ...TYPOGRAPHY.meta },
  custom: { gap: SPACING.xs, marginTop: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, minHeight: 44, ...TYPOGRAPHY.bodySmall },
  diagnostics: { marginTop: SPACING.md, paddingTop: SPACING.md, borderTopWidth: 1, borderTopColor: colors.border, gap: SPACING.xs },
});
