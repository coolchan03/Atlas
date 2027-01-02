/** Parts of the code sandbox screen: language picker, runtime notes, saved snippets and saved test suites. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles, type ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  availablePlaygroundLanguages, type PlaygroundLanguage, type SandboxRuntimeStatus,
} from '../../services/sandbox/runtimeStatus';
import type { SandboxSnippet } from '../../services/sandbox/snippets';

export const LanguagePicker: React.FC<{
  runtime: SandboxRuntimeStatus; online: boolean; value: PlaygroundLanguage; onChange: (language: PlaygroundLanguage) => void;
}> = ({ runtime, online, value, onChange }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.chips, { borderColor: colors.border }]} testID="code-sandbox-languages">
      {availablePlaygroundLanguages(runtime, online).map((option) => {
        const selected = option.id === value;
        return (
          <TouchableOpacity key={option.id} onPress={() => onChange(option.id)} accessibilityRole="button"
            accessibilityLabel={`${option.label} language`} accessibilityState={{ selected }}
            style={[styles.chip, { borderColor: selected ? colors.primary : colors.border }, selected && styles.chipSelected]}
            testID={`code-sandbox-lang-${option.id}`}>
            <Text style={[styles.chipText, { color: selected ? colors.primary : colors.text }]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

/** Says plainly what runs on this device and that Docker and SSH belong to the Windows desktop app. */
export const RuntimeNotes: React.FC<{ runtime: SandboxRuntimeStatus; onOpenSettings: () => void }> = ({ runtime, onOpenSettings }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const missing = [!runtime.python ? 'Python' : '', !runtime.typescript ? 'TypeScript' : ''].filter(Boolean);
  const missingNote = missing.length === 1
    ? `${missing[0]} is not installed on this device, so it is not offered here.`
    : `${missing.join(' and ')} are not installed on this device, so they are not offered here.`;
  return (
    <View style={[styles.card, { borderColor: colors.border }]} testID="code-sandbox-runtime-info">
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        JavaScript runs on this device only. The sandbox can use the network but cannot read or change your files.
      </Text>
      <Text testID="code-sandbox-languages-note" style={[styles.note, { color: colors.textSecondary }]}>
        R, Ruby, Lua and SQL also run here, after a one-time download. Rust, Java, Kotlin, Dart, Go, C, C++, C# and Swift need online compilers, which you can turn on under Sandbox runtimes.
      </Text>
      {missing.length > 0 ? (
        <Text testID="code-sandbox-runtimes-missing" style={[styles.note, { color: colors.textSecondary }]}>{missingNote}</Text>
      ) : null}
      <Text testID="code-sandbox-windows-note" style={[styles.note, { color: colors.textSecondary }]}>
        Docker and SSH sandboxes are Windows desktop features. They are not selectable on this device.
      </Text>
      <TouchableOpacity onPress={onOpenSettings} accessibilityRole="button" accessibilityLabel="Open sandbox runtime settings"
        testID="code-sandbox-runtime-link" style={styles.link}>
        <Text style={[styles.linkText, { color: colors.primary }]}>Sandbox runtimes</Text>
      </TouchableOpacity>
    </View>
  );
};

export const SnippetList: React.FC<{ snippets: SandboxSnippet[]; onLoad: (snippet: SandboxSnippet) => void; onDelete: (id: string) => void }> = ({ snippets, onLoad, onDelete }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  if (snippets.length === 0) {
    return (
      <Text testID="code-sandbox-snippets-empty" style={[styles.note, { color: colors.textMuted }]}>
        No saved snippets yet. Write some code, give it a name and choose Save snippet.
      </Text>
    );
  }
  return (
    <View testID="code-sandbox-snippet-list">
      {snippets.map((snippet) => (
        <View key={snippet.id} style={[styles.rowItem, { borderColor: colors.border }]} testID={`code-sandbox-snippet-${snippet.id}`}>
          <View style={styles.grow}>
            <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>{snippet.name}</Text>
            <Text style={[styles.note, { color: colors.textSecondary }]}>{`${snippet.language} · ${snippet.code.length} characters`}</Text>
          </View>
          <TouchableOpacity onPress={() => onLoad(snippet)} accessibilityRole="button" accessibilityLabel={`Load snippet ${snippet.name}`}
            testID={`code-sandbox-snippet-load-${snippet.id}`} style={styles.smallButton}>
            <Text style={[styles.action, { color: colors.primary }]}>Load</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onDelete(snippet.id)} accessibilityRole="button" accessibilityLabel={`Delete snippet ${snippet.name}`}
            testID={`code-sandbox-snippet-delete-${snippet.id}`} style={styles.smallButton}>
            <Text style={[styles.action, { color: colors.error }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

export const SavedSuites: React.FC<{ names: string[]; busy: boolean; onRun: (name: string) => void }> = ({ names, busy, onRun }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.card, { borderColor: colors.border }]} testID="code-sandbox-suites">
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Saved test suites</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Test suites saved by the assistant run here in the same sandbox. Each case runs on its own.
      </Text>
      {names.map((name) => (
        <View key={name} style={[styles.rowItem, { borderColor: colors.border }]} testID={`code-sandbox-suite-${name}`}>
          <Text style={[styles.itemTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{name}</Text>
          <TouchableOpacity disabled={busy} onPress={() => onRun(name)} accessibilityRole="button" accessibilityLabel={`Run test suite ${name}`}
            accessibilityState={{ disabled: busy }} testID={`code-sandbox-suite-run-${name}`} style={styles.smallButton}>
            <Text style={[styles.action, { color: colors.primary }, busy && styles.actionDisabled]}>Run</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.sm, gap: SPACING.xs },
  note: { ...TYPOGRAPHY.meta, marginTop: SPACING.xxs },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, borderWidth: 1, borderRadius: 10, padding: SPACING.xs },
  chip: { minHeight: 48, minWidth: 48, justifyContent: 'center' as const, alignItems: 'center' as const, borderWidth: 1, borderRadius: 24, paddingHorizontal: SPACING.md },
  chipSelected: { backgroundColor: colors.surfaceLight },
  chipText: { ...TYPOGRAPHY.bodySmall },
  link: { minHeight: 48, justifyContent: 'center' as const, alignSelf: 'flex-start' as const, paddingRight: SPACING.md },
  linkText: { ...TYPOGRAPHY.bodySmall },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  rowItem: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48, paddingTop: SPACING.xs },
  grow: { flex: 1 },
  itemTitle: { ...TYPOGRAPHY.body },
  smallButton: { minHeight: 48, minWidth: 48, justifyContent: 'center' as const, alignItems: 'center' as const, paddingHorizontal: SPACING.sm },
  action: { ...TYPOGRAPHY.bodySmall },
  actionDisabled: { opacity: 0.5 },
});
