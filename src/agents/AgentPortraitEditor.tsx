/**
 * Agent portrait editor (blueprint addendum C02): preview an agent in a card and a chat reply, pick a bundled
 * portrait, choose the framing, mark a favorite and optionally import a custom image from the device.
 */
import React from 'react';
import { Alert, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { pick as pickDocument, keepLocalCopy, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ShellyArt, type ShellyVariant } from '../assistant/ShellyArt';
import {
  AGENT_PORTRAIT_VARIANTS, PORTRAIT_LABELS, agentCategoryLabel, agentPortraitVariant, type AgentPortraitLike,
} from './agentArt';
import { AgentPortrait } from './AgentPortrait';

export interface AgentPortraitValues {
  portraitId?: string;
  portraitUri?: string;
  portraitStyle?: 'mascot' | 'portrait';
  favorite?: boolean;
}

interface AgentPortraitEditorProps {
  agent: AgentPortraitLike;
  onChange: (patch: Partial<AgentPortraitValues>) => void;
}

export const AgentPortraitEditor: React.FC<AgentPortraitEditorProps> = ({ agent, onChange }) => {
  const { colors } = useTheme();
  const framing: 'mascot' | 'portrait' = agent.portraitStyle === 'portrait' ? 'portrait' : 'mascot';
  const currentVariant = agentPortraitVariant(agent);
  const previewAgent = { ...agent, portraitStyle: framing };

  // Picking a built-in portrait also clears any custom image, so the choice is visible at once.
  const chooseVariant = (variant: ShellyVariant) => onChange({ portraitId: variant, portraitUri: undefined });
  const chooseCustom = async () => {
    try {
      const [file] = await pickDocument({ type: [types.images], mode: 'import', allowMultiSelection: false });
      if (!file) return;
      const local = await keepLocalCopy({ files: [{ uri: file.uri, fileName: file.name ?? 'portrait.jpg' }], destination: 'documentDirectory' });
      const done = local[0];
      if (done?.status !== 'success') throw new Error('Could not keep a copy of that picture.');
      onChange({ portraitUri: done.localUri, portraitStyle: 'portrait' });
    } catch (error: any) {
      if (!isErrorWithCode(error) || error.code !== errorCodes.OPERATION_CANCELED) {
        Alert.alert('Could not use that picture', 'Choose another image from this device and try again.');
      }
    }
  };

  return (
    <View style={styles.block} testID="agent-portrait-editor">
      <Text style={[styles.heading, { color: colors.text }]}>Portrait and style</Text>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>Choose how this agent looks in cards, the chat picker and replies. A custom image stays on this device.</Text>

      <Text style={[styles.subLabel, { color: colors.textSecondary }]}>Preview</Text>
      <View style={styles.previews} testID="agent-portrait-preview">
        <View style={[styles.cardPreview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AgentPortrait agent={previewAgent} size={56} testID="agent-portrait-preview-card" />
          <View style={styles.previewText}>
            <Text style={[styles.previewName, { color: colors.text }]} numberOfLines={1}>{agent.name || 'New agent'}</Text>
            <Text style={[styles.previewMeta, { color: colors.textMuted }]}>{agentCategoryLabel(previewAgent)}</Text>
            {agent.description ? <Text style={[styles.previewMeta, { color: colors.textSecondary }]} numberOfLines={1}>{agent.description}</Text> : null}
          </View>
        </View>
        <View style={[styles.chatPreview, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="agent-portrait-chat-preview">
          <AgentPortrait agent={previewAgent} size={24} decorative />
          <View style={[styles.chatBubble, { backgroundColor: colors.surfaceLight, borderColor: colors.border }]}>
            <Text style={[styles.previewMeta, { color: colors.text }]}>{agent.name || 'Agent'} is ready to help.</Text>
          </View>
        </View>
        <View style={[styles.heroPreview, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="agent-portrait-hero-preview">
          <AgentPortrait agent={previewAgent} size={176} testID="agent-portrait-large-preview" />
          <Text style={[styles.previewMeta, { color: colors.textMuted }]}>Large portrait preview</Text>
        </View>
      </View>

      <Text style={[styles.subLabel, { color: colors.textSecondary }]}>Built-in portraits</Text>
      <View style={styles.grid}>
        {AGENT_PORTRAIT_VARIANTS.map((variant) => {
          const selected = !agent.portraitUri && (agent.portraitId === variant || (!agent.portraitId && currentVariant === variant));
          return (
            <TouchableOpacity key={variant} testID={`agent-portrait-option-${variant}`} onPress={() => chooseVariant(variant)}
              accessibilityRole="button" accessibilityLabel={`${PORTRAIT_LABELS[variant]} portrait`} accessibilityState={{ selected }}
              style={[styles.option, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surface : colors.background }]}>
              <ShellyArt variant={variant} size={42} decorative testID={`agent-portrait-option-art-${variant}`} />
              <Text style={[styles.optionLabel, { color: selected ? colors.primary : colors.textSecondary }]}>{PORTRAIT_LABELS[variant]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.subLabel, { color: colors.textSecondary }]}>Framing</Text>
      <View style={styles.chips}>
        {(['mascot', 'portrait'] as const).map((option) => {
          const selected = framing === option;
          return (
            <TouchableOpacity key={option} testID={`agent-portrait-style-${option}`} onPress={() => onChange({ portraitStyle: option })}
              accessibilityRole="button" accessibilityLabel={`${option === 'mascot' ? 'Mascot' : 'Portrait'} style`} accessibilityState={{ selected }}
              style={[styles.chip, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surface : colors.background }]}>
              <Text style={[styles.chipText, { color: selected ? colors.primary : colors.textSecondary }]}>{option === 'mascot' ? 'Mascot' : 'Portrait'}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>Mascot shows the whole character. Portrait crops a custom image to fill the frame.</Text>

      <View style={styles.customRow}>
        <TouchableOpacity testID="agent-portrait-custom" onPress={() => { void chooseCustom(); }} accessibilityRole="button"
          style={[styles.customButton, { borderColor: colors.border }]}>
          <Icon name="image" size={16} color={colors.primary} />
          <Text style={[styles.customText, { color: colors.primary }]}>{agent.portraitUri ? 'Choose a different image' : 'Choose a custom image'}</Text>
        </TouchableOpacity>
        {agent.portraitUri ? (
          <TouchableOpacity testID="agent-portrait-remove" onPress={() => onChange({ portraitUri: undefined })} accessibilityRole="button" style={styles.removeBtn}>
            <Icon name="trash-2" size={16} color={colors.error} />
            <Text style={[styles.customText, { color: colors.error }]}>Remove custom image</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.favoriteRow}>
        <View style={styles.favoriteText}>
          <Text style={[styles.subLabel, { color: colors.text }]}>Favorite</Text>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>Show this agent first in the Favorites filter.</Text>
        </View>
        <Switch value={agent.favorite === true} onValueChange={(favorite) => onChange({ favorite })} accessibilityLabel="Favorite agent" testID="agent-favorite-toggle" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  block: { marginTop: SPACING.md, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.body },
  hint: { ...TYPOGRAPHY.bodySmall },
  subLabel: { ...TYPOGRAPHY.label, marginTop: SPACING.md, marginBottom: SPACING.xs },
  previews: { gap: SPACING.sm },
  heroPreview: { alignItems: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 10, padding: SPACING.sm },
  cardPreview: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 10, padding: SPACING.sm },
  previewText: { flex: 1, minWidth: 0 },
  previewName: { ...TYPOGRAPHY.body },
  previewMeta: { ...TYPOGRAPHY.meta },
  chatPreview: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 10, padding: SPACING.sm },
  chatBubble: { borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, flexShrink: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  option: { width: 78, borderWidth: 1, borderRadius: 10, paddingVertical: SPACING.xs, alignItems: 'center', gap: 2 },
  optionLabel: { ...TYPOGRAPHY.metaSmall },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 44, justifyContent: 'center' },
  chipText: { ...TYPOGRAPHY.bodySmall },
  customRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.sm },
  customButton: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: 44 },
  removeBtn: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.sm, minHeight: 44 },
  customText: { ...TYPOGRAPHY.bodySmall },
  favoriteRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginTop: SPACING.md },
  favoriteText: { flex: 1 },
});
