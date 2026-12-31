import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY , FONT_SIZE, FONTS } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { currentTarget } from '../platform/featureSupport';
import { Button } from '../components/Button';
import { createPairing, formatCode } from '../pairing/pairingCode';
import { tgCall, type TgUser } from './telegramApi';
import { looksLikeBotToken, saveTelegramToken } from './telegramToken';
import { useTelegram } from './telegramStore';

function secureRandom(): number {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) { const a = new Uint32Array(1); c.getRandomValues(a); return a[0] / 2 ** 32; }
  return Math.random();
}

/** Use Atlas from Telegram: set up your own bot, pair your chat, and get answers and approval buttons on the phone. */
export const TelegramScreen: React.FC = () => {
  const { colors } = useTheme();
  const t = useTelegram();
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const bridgeOnThisBuild = currentTarget() === 'windows';

  const saveToken = async () => {
    const value = token.trim();
    if (!looksLikeBotToken(value)) { setNote('That does not look like a bot token. It is the long line @BotFather sends, with a colon in it.'); return; }
    setBusy(true);
    try {
      const me = await tgCall<TgUser>({ fetcher: (url, init) => fetch(url, init), token: value }, 'getMe');
      await saveTelegramToken(value);
      t.set({ botName: me.username ?? me.first_name ?? 'your bot', enabled: true, tokenVersion: t.tokenVersion + 1 });
      setToken('');
      setNote(`Saved. Your bot is @${me.username ?? me.first_name}. Next, make a pairing code.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not check the token.');
    } finally { setBusy(false); }
  };

  const pair = () => {
    const pending = createPairing(secureRandom, Date.now());
    t.set({ pairing: pending, enabled: true });
    setNote('');
  };

  const forget = async () => { await saveTelegramToken(''); t.set({ enabled: false, botName: null, tokenVersion: t.tokenVersion + 1 }); t.unpair(); setNote('The bot token and pairing are removed from this device.'); };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="telegram-screen">
      <ScreenHeader title="Telegram" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {!bridgeOnThisBuild && (
          <Text style={[styles.note, { color: colors.error }]} testID="telegram-platform-note">
            The Telegram bridge runs only in the Atlantis Windows app. On this build you can save a bot token, but Atlantis cannot answer Telegram messages or send approval buttons.
          </Text>
        )}
        <Text style={[styles.note, { color: colors.textSecondary }]}>Message Atlantis from your phone for plain-text answers. You can also answer approval questions from there when you are away from the computer. Messages cannot run tools. Atlantis must be open on the computer to answer.</Text>

        <Text style={[styles.section, { color: colors.textSecondary }]}>1. Make your own bot</Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>In Telegram, open @BotFather, send /newbot and follow its two questions. It replies with a bot token. Paste it here. The token stays in this device's secure store.</Text>
        <TouchableOpacity
          style={styles.link}
          onPress={() => { Linking.openURL('https://t.me/BotFather').catch(() => setNote('Could not open Telegram. Open @BotFather in the Telegram app.')); }}
          accessibilityRole="link"
          testID="telegram-botfather-link"
        >
          <Icon name="external-link" size={16} color={colors.primary} />
          <Text style={[styles.linkText, { color: colors.primary }]}>Open @BotFather to get a bot token</Text>
        </TouchableOpacity>
        {t.botName ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="telegram-bot">Your bot: @{t.botName}</Text> : null}
        <TextInput testID="telegram-token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" autoCorrect={false}
          placeholder="Bot token from @BotFather" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title={busy ? 'Checking' : 'Save and check the token'} onPress={saveToken} disabled={busy || !token.trim()} testID="telegram-save" />

        <Text style={[styles.section, { color: colors.textSecondary }]}>2. Pair your chat</Text>
        {t.chatId !== null ? (
          <>
            <Text style={[styles.note, { color: colors.textSecondary }]} testID="telegram-paired">Paired with {t.chatName ? `@${t.chatName}` : 'your Telegram chat'}. Atlantis answers only this chat and ignores everyone else.</Text>
            <Button title="Unpair" variant="secondary" onPress={() => t.unpair()} testID="telegram-unpair" />
          </>
        ) : (
          <>
            <Text style={[styles.note, { color: colors.textSecondary }]}>Make a code, then send it to your bot as /start followed by the code. It works once, for five minutes.</Text>
            {t.pairing ? <Text style={[styles.code, { color: colors.text }]} selectable testID="telegram-code">/start {formatCode(t.pairing.code)}</Text> : null}
            <Button title="Make a pairing code" onPress={pair} disabled={!t.botName} testID="telegram-pair" />
          </>
        )}

        <Text style={[styles.section, { color: colors.textSecondary }]}>3. Choose what it does</Text>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: colors.text }]}>Telegram on</Text>
          <Switch
            value={t.enabled}
            onValueChange={(v) => {
              if (v && !t.botName) { setNote('Save and check a bot token first. Then you can turn Telegram on.'); return; }
              setNote('');
              t.set({ enabled: v });
            }}
            accessibilityLabel="Telegram on"
            testID="telegram-enabled"
            trackColor={{ false: colors.border, true: `${colors.primary}80` }}
            thumbColor={t.enabled ? colors.primary : colors.textMuted}
          />
        </View>
        {!t.botName && !t.enabled ? <Text style={[styles.note, { color: colors.textMuted }]} testID="telegram-needs-token">Telegram stays off until a bot token is saved.</Text> : null}
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: colors.text }]}>Answer messages sent from Telegram</Text>
          <Switch value={t.answer} onValueChange={(v) => t.set({ answer: v })} accessibilityLabel="Answer messages sent from Telegram" testID="telegram-answer" trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={t.answer ? colors.primary : colors.textMuted} />
        </View>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: colors.text }]}>Send approval buttons to Telegram</Text>
          <Switch value={t.approvals} onValueChange={(v) => t.set({ approvals: v })} accessibilityLabel="Send approval buttons to Telegram" testID="telegram-approvals" trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={t.approvals ? colors.primary : colors.textMuted} />
        </View>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: colors.text }]}>Always on in the background</Text>
          <Switch value={t.alwaysOn} onValueChange={(v) => t.set({ alwaysOn: v })} accessibilityLabel="Always on in the background" testID="telegram-always-on" trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={t.alwaysOn ? colors.primary : colors.textMuted} />
        </View>
        {t.alwaysOn && (
          <Text style={[styles.note, { color: colors.error }]} testID="telegram-always-on-warning">
            Warning: always on keeps Atlantis listening to Telegram while it is in the background. It uses more battery and data. The phone shows a notice while it runs. Keep Atlantis open: Android can still stop it after a long time in the background. Turn this on only when you need it.
          </Text>
        )}
        {t.status ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="telegram-status">{t.status}</Text> : null}
        {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="telegram-note">{note}</Text> : null}

        <Text style={[styles.section, { color: colors.textSecondary }]}>Good to know</Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>Messages and approval questions pass through Telegram's servers, so they are not private the way an on-device chat is. Messages sent from Telegram get a plain answer: Atlantis does not run tools for them. Approval buttons only answer questions this computer asked, and the first answer counts, here or on the phone.</Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>Why not WhatsApp or Signal? WhatsApp only offers bots to registered businesses, and Signal has no bot accounts at all, so neither can be connected with a personal account. Telegram lets anyone make a bot in a minute, for free.</Text>
        <Button title="Remove the bot from this device" variant="secondary" onPress={forget} testID="telegram-forget" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  section: { ...TYPOGRAPHY.label, marginTop: SPACING.md, textTransform: 'uppercase' },
  note: { ...TYPOGRAPHY.bodySmall },
  rowLabel: { ...TYPOGRAPHY.body, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  code: { ...TYPOGRAPHY.body, fontFamily: FONTS.mono, fontSize: FONT_SIZE.title, paddingVertical: SPACING.sm },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
  link: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, alignSelf: 'flex-start' },
  linkText: { ...TYPOGRAPHY.bodySmall },
});
