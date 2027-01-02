import React from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { scrim } from '../design/hues';
import { SIZES } from '../design/tokens';

export interface ChatsVaultModalProps {
  visible: boolean;
  pin: string;
  error: string;
  busy: boolean;
  onPin: (pin: string) => void;
  onClose: () => void;
  onOpen: () => void;
}

/** The hidden-vault PIN dialog: unlocks every locked chat that uses the same PIN. */
export function ChatsVaultModal({ visible, pin, error, busy, onPin, onClose, onOpen }: ChatsVaultModalProps) {
  const { colors } = useTheme();
  const canOpen = pin.length >= 4 && !busy;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.box, { backgroundColor: colors.surface }]} accessibilityViewIsModal testID="chats-vault-dialog">
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Enter PIN</Text>
          <Text style={{ color: colors.textSecondary }}>Locked chats stay hidden until you enter the PIN they share.</Text>
          <TextInput
            value={pin}
            onChangeText={(value) => onPin(value.replace(/\D/g, '').slice(0, 12))}
            placeholder="4–12 digits"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            keyboardType="number-pad"
            autoFocus
            editable={!busy}
            maxLength={12}
            returnKeyType="done"
            onSubmitEditing={() => { if (canOpen) onOpen(); }}
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            testID="vault-pin-input"
            accessibilityLabel="Vault PIN"
            accessibilityState={{ disabled: busy }}
          />
          {!!error && <Text testID="vault-error" accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>}
          <View style={styles.buttons}>
            <TouchableOpacity
              testID="vault-cancel"
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={onClose}
              style={styles.dialogButton}
            >
              <Text style={{ color: colors.text }}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="vault-open"
              accessibilityRole="button"
              accessibilityLabel="Open vault"
              accessibilityState={{ disabled: !canOpen, busy }}
              disabled={!canOpen}
              onPress={onOpen}
              style={styles.dialogButton}
            >
              <Text style={[styles.primaryText, { color: canOpen ? colors.primary : colors.textMuted }]}>{busy ? 'Opening…' : 'Open'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: SPACING.xl, backgroundColor: scrim(0.55) },
  box: { padding: SPACING.lg, borderRadius: 14, gap: SPACING.md },
  title: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  input: { borderWidth: 1, padding: SPACING.md, borderRadius: 8 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: SPACING.sm },
  dialogButton: { minWidth: 64, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.sm },
  primaryText: { ...TYPOGRAPHY.body, fontWeight: '400' },
});
