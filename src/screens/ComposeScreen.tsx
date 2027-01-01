/**
 * The full-screen text editor: the whole screen is the writing area, with the keyboard kept clear of it. Used to write a long message
 * and to edit one. Cancel, the back button and closing the screen all leave the text as it was.
 * Improve prompt is always here for a non-empty draft; it previews changes and never sends.
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { currentCompose, finishCompose } from '../services/compose/composeRequest';
import { RewriteButton } from '../components/RewriteButton';
import { navigationRef } from '../utils/navigationRef';
import { ConnectButton } from '../connect/ConnectButton';

export const ComposeScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  // The request this screen was opened for (read once, so a newer request is not mistaken for it).
  const [request] = useState(() => currentCompose());
  const [text, setText] = useState(request?.initial ?? '');
  // Closing the screen any way other than Save or Save only counts as cancelling, but only for the request it was opened for.
  useEffect(() => () => { if (currentCompose() === request) finishCompose(null); }, [request]);
  const close = (resend: boolean | null) => {
    if (resend === null) finishCompose(null);
    else finishCompose({ text: text.trim(), resend });
    navigation.goBack();
  };
  // Keep the typed text when opening Models to set up a text model, then leave the editor.
  const openModels = () => {
    if (currentCompose() === request) finishCompose({ text: text.trim(), resend: false });
    navigation.goBack();
    setTimeout(() => {
      if (navigationRef.isReady?.()) navigationRef.navigate('ModelsTab', { initialTab: 'text' });
      else (navigation as any).navigate?.('ModelsTab', { initialTab: 'text' });
    }, 0);
  };
  const empty = !text.trim();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'android' ? 'height' : 'padding'} keyboardVerticalOffset={0}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => close(null)} accessibilityRole="button" accessibilityLabel="Cancel" testID="compose-cancel" style={styles.action}>
          <Text style={[styles.actionText, { color: colors.textSecondary }]}>Cancel</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2} accessibilityRole="header">{request?.title ?? 'Compose'}</Text>
        <View style={styles.actions}>
          {!empty && <RewriteButton text={text} onResult={setText} colors={colors} onOpenModels={openModels} />}
          {!!request?.offerSaveOnly && (
            <TouchableOpacity onPress={() => close(false)} disabled={empty} accessibilityRole="button" accessibilityLabel="Save without sending again" accessibilityState={{ disabled: empty }} testID="compose-save-only" style={styles.action}>
              <Text style={[styles.actionText, { color: empty ? colors.textMuted : colors.primary }]}>Save only</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => close(true)} disabled={empty} accessibilityRole="button" accessibilityLabel={request?.offerSaveOnly ? 'Save and send again' : 'Done'} accessibilityState={{ disabled: empty }} testID="compose-done" style={styles.action}>
            <Text style={[styles.actionText, { color: empty ? colors.textMuted : colors.primary }]}>{request?.offerSaveOnly ? 'Send again' : 'Done'}</Text>
          </TouchableOpacity>
        </View>
        <ConnectButton />
      </View>
        <TextInput
          value={text}
          onChangeText={setText}
          autoFocus
          multiline
          textAlignVertical="top"
          placeholder="Message…"
          accessibilityLabel="Message"
          placeholderTextColor={colors.textMuted}
          testID="compose-input"
          style={[styles.input, { color: colors.text }]}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { ...TYPOGRAPHY.h2, flexShrink: 1, marginHorizontal: SPACING.sm },
  actions: { flexDirection: 'row', alignItems: 'center' },
  action: { minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  actionText: { ...TYPOGRAPHY.bodySmall },
  input: { flex: 1, paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, ...TYPOGRAPHY.body },
});
