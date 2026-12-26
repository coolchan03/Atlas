/** Small shared controls for Hypothesis Lab: chip pickers and labeled inputs with 48dp targets. */
import React, { useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View, type KeyboardTypeOptions } from 'react-native';
import { useTheme } from '../../theme';
import { createHypothesisStyles } from './theme';

export interface Choice { id: string; label: string; disabled?: boolean }

export interface ChipPickerProps {
  label: string;
  options: Choice[];
  selected: string[];
  onToggle: (id: string) => void;
  testIDPrefix: string;
  single?: boolean;
}

export const ChipPicker: React.FC<ChipPickerProps> = ({ label, options, selected, onToggle, testIDPrefix, single = false }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {options.map((option) => {
          const active = selected.includes(option.id);
          return (
            <TouchableOpacity
              key={option.id}
              style={[styles.chip, active && styles.chipActive, option.disabled && styles.buttonDisabled]}
              onPress={() => { if (!option.disabled) onToggle(option.id); }}
              disabled={!!option.disabled}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${option.label}`}
              accessibilityState={{ selected: active, disabled: !!option.disabled }}
              testID={`${testIDPrefix}-${option.id}`}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
        {single && !options.length && <Text style={styles.small}>No choices yet.</Text>}
      </View>
    </View>
  );
};

export interface ActionButtonProps {
  label: string;
  onPress: () => void;
  testID?: string;
  primary?: boolean;
  disabled?: boolean;
}

export const ActionButton: React.FC<ActionButtonProps> = ({ label, onPress, testID, primary = false, disabled = false }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <TouchableOpacity
      style={[styles.button, primary && styles.buttonPrimary, disabled && styles.buttonDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
    >
      <Text style={[styles.buttonText, primary && styles.buttonTextPrimary]}>{label}</Text>
    </TouchableOpacity>
  );
};

export interface LabeledInputProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  testID: string;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  hint?: string;
  editable?: boolean;
  onBlur?: () => void;
}

export const LabeledInput: React.FC<LabeledInputProps> = ({ label, value, onChangeText, testID, placeholder, multiline = false, keyboardType, hint, editable = true, onBlur }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      {!!hint && <Text style={styles.small}>{hint}</Text>}
      <TextInput
        style={[styles.input, multiline && styles.multiline]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        multiline={multiline}
        keyboardType={keyboardType}
        editable={editable}
        onBlur={onBlur}
        accessibilityLabel={label}
        testID={testID}
      />
    </View>
  );
};

export interface LabeledNumberInputProps {
  label: string;
  hint?: string;
  value: number;
  onChange: (value: number) => void;
  testID: string;
}

/** Number field that keeps the typed text (for example "0.") while parsing only valid values into settings. */
export const LabeledNumberInput: React.FC<LabeledNumberInputProps> = ({ label, hint, value, onChange, testID }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((current) => {
      const parsed = Number(current.replace(',', '.').trim());
      return current.trim() !== '' && parsed === value ? current : String(value);
    });
  }, [value]);
  const change = (raw: string): void => {
    setText(raw);
    const trimmed = raw.replace(',', '.').trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed)) onChange(parsed);
  };
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      {!!hint && <Text style={styles.small}>{hint}</Text>}
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={change}
        onBlur={() => setText(String(value))}
        keyboardType="decimal-pad"
        accessibilityLabel={label}
        testID={testID}
      />
    </View>
  );
};

export const formatStamp = (iso: string | undefined): string => {
  if (!iso) return 'unknown time';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
};

export const Notice: React.FC<{ text: string; tone?: 'error' | 'success' | 'plain'; testID?: string }> = ({ text, tone = 'plain', testID }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  if (!text) return null;
  return <Text style={tone === 'error' ? styles.error : tone === 'success' ? styles.success : styles.small} testID={testID}>{text}</Text>;
};

export const formatPct = (value: number | undefined, digits = 1): string => (value === undefined || !Number.isFinite(value) ? 'n/a' : `${(value * 100).toFixed(digits)}%`);
export const formatNum = (value: number | undefined, digits = 4): string => (value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));

export const parseNumberInput = (raw: string, fallback: number): number => {
  const value = Number(raw.replace(',', '.').trim());
  return Number.isFinite(value) ? value : fallback;
};
