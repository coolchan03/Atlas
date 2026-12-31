import React, { useEffect, useState } from 'react';
import { Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { NumberField } from '../components/NumberField';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { callDesktop, desktopExtrasAvailable } from './host';
import { MAIL_PRESETS, checkAccountFields, fieldsForPreset, presetForHost, presetInfo, type MailAccountConfig, type MailPreset } from '../mail/mailAccount';

const EMPTY: MailAccountConfig = { address: '', name: '', imapHost: '', imapPort: 993, imapSecure: true, smtpHost: '', smtpPort: 465, smtpSecure: true };

/**
 * Windows app, Coding rules: connects the person's own mail account so chats can read, summarize and answer email.
 * The app password is kept in the encrypted secrets store on this PC. Sending always asks first in the chat.
 */
export const MailAccountSection: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [account, setAccount] = useState<MailAccountConfig>(EMPTY);
  const [preset, setPreset] = useState<MailPreset>('gmail');
  const [password, setPassword] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!desktopExtrasAvailable()) return;
    let alive = true;
    callDesktop<{ configured: boolean; account?: MailAccountConfig }>('mail:status').then((s) => {
      if (!alive || !s?.configured || !s.account) return;
      setAccount(s.account); setPreset(presetForHost(s.account.imapHost)); setSaved(true);
    }).catch((e) => {
      if (!alive) return;
      setError(`Could not load the saved email account: ${(e as Error)?.message || 'the desktop store did not answer'}.`);
    });
    return () => { alive = false; };
  }, []);

  if (!desktopExtrasAvailable()) return null;

  const set = (patch: Partial<MailAccountConfig>) => { setAccount((a) => ({ ...a, ...patch })); setMessage(''); setError(''); };
  const choose = (id: MailPreset) => {
    setPreset(id);
    set(fieldsForPreset(id, { address: account.address, name: account.name }));
  };
  const info = presetInfo(preset);
  const form = { ...account, imapPort: String(account.imapPort), smtpPort: String(account.smtpPort) };

  const check = (): boolean => {
    const bad = checkAccountFields(form);
    if (bad) { setError(bad); return false; }
    if (!password.trim() && !saved) { setError('Enter your app password. It is stored only on this PC.'); return false; }
    return true;
  };
  const proposed = () => ({
    address: account.address.trim(), name: account.name.trim(), imapHost: account.imapHost.trim(), imapPort: account.imapPort,
    imapSecure: account.imapSecure, smtpHost: account.smtpHost.trim(), smtpPort: account.smtpPort, smtpSecure: account.smtpSecure,
    ...(password.trim() ? { password: password.trim() } : {}),
  });

  const save = async () => {
    if (busy) return;
    if (!check()) return;
    setError(''); setMessage(''); setBusy('save');
    try {
      await callDesktop('mail:save', proposed());
      setPassword(''); setSaved(true); setMessage('Saved on this PC.');
    } catch (e) {
      setError((e as Error)?.message || 'The settings could not be saved.');
    } finally { setBusy(null); }
  };
  const test = async () => {
    if (busy) return;
    if (!check()) return;
    setError(''); setMessage(''); setBusy('test');
    try {
      // Test the settings in the form first. The saved account is replaced only when the connection works.
      const result = await callDesktop<{ messages?: number; unseen?: number }>('mail:test', proposed());
      try {
        await callDesktop('mail:save', proposed());
      } catch (e) {
        setError((e as Error)?.message || 'The connection worked, but the settings could not be saved on this PC. Try again.');
        return;
      }
      setPassword(''); setSaved(true);
      setMessage(`Connected. INBOX has ${result.messages ?? 0} messages, ${result.unseen ?? 0} unread. Saved on this PC.`);
    } catch (e) {
      setError((e as Error)?.message || 'The connection test failed. The saved account was not changed.');
    } finally { setBusy(null); }
  };
  const clear = async () => {
    setBusy('clear');
    try {
      await callDesktop('mail:clear');
      setAccount(EMPTY); setPassword(''); setSaved(false); setMessage('Email account removed from this PC.'); setError('');
    } catch (e) { setError((e as Error).message || 'The account could not be removed.'); }
    finally { setBusy(null); }
  };

  return (
    <View style={styles.wrap} testID="mail-account">
      <Text style={[styles.title, { color: colors.text }]}>Email account</Text>
      <Text style={styles.meta}>Connect your own mailbox so a chat can read and summarize email and draft replies. Sending always asks you first. Your app password is stored only on this PC in the encrypted secrets store. Nothing is sent or read until you ask in a chat.</Text>
      <View style={styles.chips}>
        {MAIL_PRESETS.map((p) => (
          <TouchableOpacity key={p.id} onPress={() => choose(p.id)} testID={`mail-preset-${p.id}`} accessibilityRole="button" accessibilityState={{ selected: preset === p.id }}
            style={[styles.chip, { borderColor: preset === p.id ? colors.primary : colors.border }]}>
            <Text style={{ color: preset === p.id ? colors.primary : colors.textSecondary }}>{p.label}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity onPress={() => choose('custom')} testID="mail-preset-custom" accessibilityRole="button" accessibilityState={{ selected: preset === 'custom' }}
          style={[styles.chip, { borderColor: preset === 'custom' ? colors.primary : colors.border }]}>
          <Text style={{ color: preset === 'custom' ? colors.primary : colors.textSecondary }}>Other</Text>
        </TouchableOpacity>
      </View>
      <TextInput value={account.address} onChangeText={(address) => set({ address })} placeholder="Full email address, for example you@gmail.com" autoCapitalize="none" keyboardType="email-address"
        placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="Email address" testID="mail-address" />
      <TextInput value={account.name} onChangeText={(name) => set({ name })} placeholder="Your name, shown on emails you send (optional)"
        placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="Your name" testID="mail-name" />
      <TextInput value={password} onChangeText={(p) => { setPassword(p); setMessage(''); setError(''); }} placeholder={saved ? 'App password (leave empty to keep the saved one)' : 'App password (not your normal password)'}
        secureTextEntry autoCapitalize="none" placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="App password" testID="mail-app-password" />
      <Text style={styles.meta} testID="mail-password-help">{info ? info.passwordHelp : 'Use an app password if your mail provider asks for one. Your mail server needs IMAP and SMTP with a secure connection.'}</Text>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.meta}>Incoming mail server (IMAP)</Text>
          <TextInput value={account.imapHost} onChangeText={(imapHost) => set({ imapHost })} autoCapitalize="none" placeholder="imap.gmail.com"
            placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="IMAP server" testID="mail-imap-host" />
        </View>
        <View style={styles.port}>
          <Text style={styles.meta}>Port</Text>
          <NumberField value={account.imapPort || null} onChange={(port) => set({ imapPort: port ?? 0 })} emptyValue={null} max={65535}
            placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="IMAP port" testID="mail-imap-port" />
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.meta}>Outgoing mail server (SMTP)</Text>
          <TextInput value={account.smtpHost} onChangeText={(smtpHost) => set({ smtpHost })} autoCapitalize="none" placeholder="smtp.gmail.com"
            placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="SMTP server" testID="mail-smtp-host" />
        </View>
        <View style={styles.port}>
          <Text style={styles.meta}>Port</Text>
          <NumberField value={account.smtpPort || null} onChange={(port) => set({ smtpPort: port ?? 0 })} emptyValue={null} max={65535}
            placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="SMTP port" testID="mail-smtp-port" />
        </View>
      </View>
      <View style={styles.row}>
        <Text style={[styles.meta, styles.flex]}>Use SSL/TLS on the outgoing server (on for port 465; off for STARTTLS on port 587)</Text>
        <Switch value={account.smtpSecure} onValueChange={(smtpSecure) => set({ smtpSecure })} accessibilityLabel="SMTP uses SSL/TLS directly" testID="mail-smtp-secure" />
      </View>
      <View style={styles.buttons}>
        <Button title={busy === 'save' ? 'Saving' : 'Save'} onPress={() => { void save(); }} disabled={busy !== null} testID="mail-save" />
        <Button title={busy === 'test' ? 'Testing' : 'Test connection'} variant="outline" onPress={() => { void test(); }} disabled={busy !== null} testID="mail-test" />
        {saved ? <Button title="Remove account" variant="ghost" onPress={() => { void clear(); }} disabled={busy !== null} testID="mail-clear" /> : null}
      </View>
      {message ? <Text style={[styles.meta, { color: colors.primary }]} testID="mail-message">{message}</Text> : null}
      {error ? <Text style={[styles.meta, { color: colors.error }]} testID="mail-error">{error}</Text> : null}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) => ({
  wrap: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { borderWidth: 1, borderRadius: 6, paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm },
  input: { ...TYPOGRAPHY.bodySmall, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm, flex: 1 },
  row: { flexDirection: 'row' as const, alignItems: 'flex-end' as const, gap: SPACING.sm },
  flex: { flex: 1 },
  port: { width: 76 },
  buttons: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
});
