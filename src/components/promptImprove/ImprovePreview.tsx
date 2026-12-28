import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  IMAGE_PROMPT_STYLES, type ImagePromptStyle,
} from '../../prompts/improvePrompt';
import { useImproveStyles } from './styles';

export interface ImprovePreviewProps {
  original: string;
  proposed: string;
  editing: boolean;
  canUndoEdit: boolean;
  canApply: boolean;
  stale: boolean;
  ambiguities: string[];
  keptDetails: boolean;
  imageMode: boolean;
  style?: ImagePromptStyle;
  customTemplate?: string;
  onChangeStyle: (style: ImagePromptStyle) => void;
  onChangeCustomTemplate: (template: string) => void;
  onChangeProposed: (text: string) => void;
  onToggleEdit: () => void;
  onUndo: () => void;
  onApply: () => void;
  onCancel: () => void;
  onBack?: () => void;
}

/** Original and Proposed side by side (stacked) with Apply, Edit, Undo and Cancel. Never sends. */
export const ImprovePreview: React.FC<ImprovePreviewProps> = (props) => {
  const styles = useImproveStyles();
  const {
    original, proposed, editing, canUndoEdit, canApply, stale, ambiguities, keptDetails,
    imageMode, style, customTemplate, onChangeStyle, onChangeCustomTemplate, onChangeProposed,
    onToggleEdit, onUndo, onApply, onCancel, onBack,
  } = props;
  return (
    <View style={styles.section} testID="improve-preview">
      {imageMode && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Image style</Text>
          <View style={styles.chipRow}>
            {IMAGE_PROMPT_STYLES.map((option) => {
              const selected = option.id === style;
              return (
                <TouchableOpacity
                  key={option.id}
                  testID={`improve-style-${option.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Image style: ${option.label}`}
                  onPress={() => onChangeStyle(option.id)}
                  style={[styles.chip, selected && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextActive]}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {style === 'custom' && (
            <>
              <TextInput
                testID="improve-custom-preset"
                accessibilityLabel="Custom image prompt preset"
                value={customTemplate ?? ''}
                onChangeText={onChangeCustomTemplate}
                multiline
                style={styles.codeInput}
                placeholder="{subject}, your style. {exclusions}"
              />
              <Text style={styles.hint}>Use {'{subject}'} and {'{exclusions}'} where they fit. Saved for this image model.</Text>
            </>
          )}
        </View>
      )}
      <View style={styles.previewBox} testID="improve-original">
        <Text style={styles.previewLabel}>Original</Text>
        <Text style={styles.previewText} selectable>{original}</Text>
      </View>
      <View style={styles.previewBox}>
        <Text style={styles.previewLabel}>Proposed</Text>
        {editing ? (
          <TextInput
            testID="improve-proposed-input"
            accessibilityLabel="Edit proposed prompt"
            value={proposed}
            onChangeText={onChangeProposed}
            multiline
            autoFocus
            style={styles.proposedInput}
          />
        ) : (
          <Text testID="improve-proposed" style={styles.previewText} selectable>{proposed}</Text>
        )}
      </View>
      {keptDetails && (
        <Text style={styles.note} testID="improve-kept-note">Kept the details from your text that must not change.</Text>
      )}
      {ambiguities.length > 0 && (
        <View testID="improve-ambiguities">
          <Text style={styles.warning}>Check these:</Text>
          {ambiguities.map((item) => <Text key={item} style={styles.listItem}>{`- ${item}`}</Text>)}
        </View>
      )}
      {stale && (
        <Text style={styles.warning} testID="improve-stale-note">
          Draft changed. Apply is off so your newer text stays safe.
        </Text>
      )}
      {imageMode && style === 'original' && (
        <Text style={styles.note} testID="improve-original-note">Original keeps your text. Pick a style to see new wording.</Text>
      )}
      <View style={styles.buttonRow}>
        <TouchableOpacity
          testID="improve-apply"
          accessibilityRole="button"
          accessibilityLabel="Apply proposed prompt"
          accessibilityState={{ disabled: !canApply }}
          disabled={!canApply}
          onPress={onApply}
          style={[styles.primaryButton, !canApply && styles.disabled]}
        >
          <Text style={styles.primaryButtonText}>Apply</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="improve-edit"
          accessibilityRole="button"
          accessibilityLabel={editing ? 'Finish editing proposed prompt' : 'Edit proposed prompt'}
          onPress={onToggleEdit}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>{editing ? 'Done' : 'Edit'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="improve-undo"
          accessibilityRole="button"
          accessibilityLabel="Undo edits to proposed prompt"
          accessibilityState={{ disabled: !canUndoEdit }}
          disabled={!canUndoEdit}
          onPress={onUndo}
          style={[styles.secondaryButton, !canUndoEdit && styles.disabled]}
        >
          <Text style={styles.secondaryButtonText}>Undo</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="improve-cancel"
          accessibilityRole="button"
          accessibilityLabel="Cancel and keep original"
          onPress={onCancel}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </TouchableOpacity>
      </View>
      {onBack && (
        <TouchableOpacity testID="improve-back" accessibilityRole="button" accessibilityLabel="Choose another action" onPress={onBack} style={styles.headerButton}>
          <Text style={styles.headerButtonText}>Choose another action</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};
