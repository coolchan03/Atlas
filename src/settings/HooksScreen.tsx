/**
 * Settings screen for lifecycle hooks (Hermes Agent style): shell commands that run before or after a tool call, or when
 * a chat starts or ends. Hooks run only in the Windows app, where each command is first approved in the desktop dialog.
 * A hook that fails, times out or breaks before a tool call stops that tool and tells the assistant why.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import {
  HOOK_EVENTS, HOOK_EVENT_INFO, HOOK_LIMITS, MAX_HOOK_TIMEOUT_MS, MIN_HOOK_TIMEOUT_MS,
  useHookStore, HOOK_TEMPLATES, type ExtensionHook, type HookEvent,
} from '../extensions/hookStore';

const hooksCanRun = (): boolean =>
  typeof (globalThis as { atlasHost?: { shell?: { run?: unknown } } }).atlasHost?.shell?.run === 'function';

const eventLabel = (id: HookEvent): string => HOOK_EVENT_INFO.find((info) => info.id === id)?.label ?? id;

/** One saved hook: name, event, matcher, command, on switch and remove. */
const HookCard: React.FC<{ hook: ExtensionHook }> = ({ hook }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`hook-row-${hook.id}`}>
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{hook.name}</Text>
        <Switch
          value={hook.enabled}
          onValueChange={(value) => useHookStore.getState().setEnabled(hook.id, value)}
          accessibilityLabel={`${hook.name} on`}
          testID={`hook-enabled-${hook.id}`}
          trackColor={{ false: colors.border, true: `${colors.primary}80` }}
          thumbColor={hook.enabled ? colors.primary : colors.textMuted}
        />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>{eventLabel(hook.event)} | {hook.matcher ? `Tool: ${hook.matcher}` : 'Every tool'} | {Math.round(hook.timeoutMs / 1000)} s</Text>
      <Text style={[styles.command, { color: colors.text, borderColor: colors.border }]} selectable numberOfLines={3}>{hook.command}</Text>
      <Button title="Remove" variant="outline" size="small" onPress={() => useHookStore.getState().removeHook(hook.id)} testID={`hook-remove-${hook.id}`} />
    </View>
  );
};

/** Settings screen for hooks. */
export const HooksScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const hooks = useHookStore((s) => s.hooks);
  const [name, setName] = useState('');
  const [event, setEvent] = useState<HookEvent>('pre_tool_call');
  const [matcher, setMatcher] = useState('');
  const [command, setCommand] = useState('');
  const [seconds, setSeconds] = useState('15');
  const [note, setNote] = useState('');
  const onWindows = hooksCanRun();

  const add = () => {
    setNote('');
    const timeout = Number(seconds);
    try {
      useHookStore.getState().addHook({
        name,
        event,
        matcher,
        command,
        ...(Number.isFinite(timeout) && timeout > 0 ? { timeoutMs: timeout * 1000 } : {}),
      });
      setName('');
      setMatcher('');
      setCommand('');
      setNote('Hook added. It is on until you switch it off.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not add the hook.');
    }
  };

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top', 'bottom']} testID="hooks-screen">
      {!embedded && <ScreenHeader title="Hooks" />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Hooks run a command when a tool is about to run, after it runs, or when an ordinary chat starts or ends.
          They run only in the Windows app. Each run asks for your approval in a desktop dialog first, and a hook before a tool call that fails, times out or breaks stops that tool. Private chats, helper chats and channel history do not run chat hooks.
        </Text>
        {!onWindows ? (
          <Text style={[styles.note, { color: colors.error }]} testID="hooks-needs-windows">
            Hooks need the Windows desktop app. You can add them here and they stay saved, but they are skipped on this build. Every other build shows this note instead of running a command.
          </Text>
        ) : null}

        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.title, { color: colors.text }]}>Add a hook</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>Ready-made (fills the form for you to check)</Text>
          <View style={styles.chips}>
            {HOOK_TEMPLATES.map((item) => (
              <Button key={item.id} title={item.name} size="small" variant="outline" testID={`hook-template-${item.id}`}
                onPress={() => { setName(item.name); setEvent(item.event); setMatcher(''); setCommand(item.command); }} />
            ))}
          </View>
          <TextInput value={name} onChangeText={setName} placeholder="Name (optional)" placeholderTextColor={colors.textMuted}
            style={inputStyle} maxLength={HOOK_LIMITS.name} testID="hook-name" />
          <Text style={[styles.note, { color: colors.textSecondary }]}>When it runs</Text>
          <View style={styles.chips}>
            {HOOK_EVENTS.map((id) => (
              <Button key={id} title={eventLabel(id)} size="small" variant="outline" active={event === id}
                onPress={() => setEvent(id)} testID={`hook-event-${id}`} />
            ))}
          </View>
          <Text style={[styles.note, { color: colors.textSecondary }]}>{HOOK_EVENT_INFO.find((info) => info.id === event)?.hint}</Text>
          <TextInput value={matcher} onChangeText={setMatcher} placeholder="Tool name or prefix, e.g. github_* (empty = all tools)"
            placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle}
            maxLength={HOOK_LIMITS.matcher} testID="hook-matcher" />
          <TextInput value={command} onChangeText={setCommand} placeholder="Command to run (PowerShell on Windows)"
            placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} multiline style={[inputStyle, styles.commandInput]}
            maxLength={HOOK_LIMITS.command} testID="hook-command" />
          <TextInput value={seconds} onChangeText={setSeconds} placeholder="Time limit in seconds" placeholderTextColor={colors.textMuted}
            keyboardType="number-pad" style={inputStyle} testID="hook-timeout" />
          <Text style={[styles.note, { color: colors.textSecondary }]}>The time limit is {MIN_HOOK_TIMEOUT_MS / 1000} to {MAX_HOOK_TIMEOUT_MS / 1000} seconds. Session hooks have no tool name, so a tool matcher only runs on tool hooks.</Text>
          <Button title="Add hook" onPress={add} testID="hook-add" />
          {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="hook-note">{note}</Text> : null}
        </View>

        <Text style={[styles.section, { color: colors.text }]}>Saved hooks ({hooks.length})</Text>
        {hooks.length === 0 ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="hooks-empty">No hooks yet.</Text> : null}
        {hooks.map((hook) => <HookCard key={hook.id} hook={hook} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  section: { ...TYPOGRAPHY.body, marginTop: SPACING.sm },
  title: { ...TYPOGRAPHY.body, flexShrink: 1 },
  note: { ...TYPOGRAPHY.bodySmall },
  command: { ...TYPOGRAPHY.bodySmall, padding: SPACING.sm },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
  commandInput: { minHeight: 88, textAlignVertical: 'top' },
});
