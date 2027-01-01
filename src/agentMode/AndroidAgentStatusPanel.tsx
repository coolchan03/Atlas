/**
 * Android Agent Mode: phone state, Android-owned flows, Windows-only limits and the honest list of what Android
 * can stop. Text only, with Feather icons and 48dp controls.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { ANDROID_WORK_LIMITS } from '../platform/androidWorkJob';
import { agentModeScope, ANDROID_AGENT_LIMITATION } from '../platform/agentScope';
import { androidAgentEnvironmentNotices, type AndroidAgentEnvironment } from './androidAgentJob';

interface Props {
  environment: AndroidAgentEnvironment;
  onRefresh: () => void;
  refreshing: boolean;
}

interface EnvRow {
  id: string;
  icon: string;
  label: string;
  value: string;
  warn: boolean;
}

/** Turns the probed environment into plain rows. Unknown values say so instead of guessing. Pure. */
export function androidAgentEnvRows(env: AndroidAgentEnvironment): EnvRow[] {
  const rows: EnvRow[] = [
    env.online === true
      ? { id: 'network', icon: 'wifi', label: 'Network', value: 'Online', warn: false }
      : env.online === false
        ? { id: 'network', icon: 'wifi-off', label: 'Network', value: 'Offline or airplane mode', warn: true }
        : { id: 'network', icon: 'wifi-off', label: 'Network', value: 'Not available on this build', warn: false },
    env.notifications === 'ready'
      ? { id: 'notifications', icon: 'bell', label: 'Notifications', value: 'On. The progress notice can show Stop.', warn: false }
      : env.notifications === 'off'
        ? { id: 'notifications', icon: 'bell-off', label: 'Notifications', value: 'Off. The notice cannot show Stop; use Stop here.', warn: true }
        : { id: 'notifications', icon: 'bell-off', label: 'Notifications', value: 'Not available on this build', warn: false },
    {
      id: 'power', icon: env.charging ? 'battery-charging' : 'battery', label: 'Power',
      value: env.charging === true ? 'Connected to power' : env.battery !== null ? `On battery, ${Math.round(env.battery)}%` : 'Battery level not available',
      warn: env.lowPowerMode || env.hot,
    },
    {
      id: 'app', icon: 'smartphone', label: 'App',
      value: env.appState === 'background' || env.appState === 'inactive' ? 'In the background' : env.appState === 'active' ? 'Open on screen' : 'Not available on this build',
      warn: env.appState === 'background' || env.appState === 'inactive',
    },
  ];
  if (env.batterySaver !== null) rows.push({ id: 'battery-saver', icon: 'zap', label: 'Battery Saver', value: env.batterySaver ? 'On' : 'Off', warn: env.batterySaver });
  if (env.deviceIdle === true) rows.push({ id: 'doze', icon: 'moon', label: 'Doze', value: 'On. Android may delay background work.', warn: true });
  if (env.screenOn === false) rows.push({ id: 'screen', icon: 'smartphone', label: 'Screen', value: 'Off', warn: true });
  if (env.hot) rows.push({ id: 'heat', icon: 'thermometer', label: 'Temperature', value: 'The phone is hot', warn: true });
  if (env.lowPowerMode) rows.push({ id: 'low-power', icon: 'battery', label: 'Atlantis low-power mode', value: 'On', warn: true });
  return rows;
}

export const AndroidAgentStatusPanel: React.FC<Props> = ({ environment, onRefresh, refreshing }) => {
  const { colors } = useTheme();
  const scope = agentModeScope('android');
  const rows = androidAgentEnvRows(environment);
  const notices = androidAgentEnvironmentNotices(environment);
  const limits = Object.values(ANDROID_WORK_LIMITS);
  return (
    <View style={styles.stack}>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="android-agent-status">
        <View style={styles.cardHead}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Phone status</Text>
          <TouchableOpacity
            onPress={onRefresh}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh phone status"
            accessibilityState={{ disabled: refreshing, busy: refreshing }}
            style={[styles.iconButton, { borderColor: colors.border }]}
            testID="android-agent-refresh"
          >
            <Icon name="refresh-cw" size={18} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.primary }]}>{refreshing ? 'Checking' : 'Refresh'}</Text>
          </TouchableOpacity>
        </View>
        {rows.map((row) => (
          <View key={row.id} style={styles.row} testID={`android-agent-env-${row.id}`} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
            <Icon name={row.icon} size={18} color={row.warn ? colors.warning : colors.textSecondary} />
            <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{row.label}</Text>
            <Text style={[styles.rowValue, { color: row.warn ? colors.warning : colors.text }]}>{row.value}</Text>
          </View>
        ))}
        {notices.map((notice, index) => (
          <View key={notice} style={styles.notice} testID={`android-agent-notice-${index}`} accessible accessibilityLabel={notice}>
            <Icon name="alert-circle" size={18} color={colors.warning} />
            <Text style={[styles.noticeText, { color: colors.text }]}>{notice}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="android-agent-scope">
        <Text style={[styles.cardTitle, { color: colors.text }]}>What Agent Mode can use on Android</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>{scope.summary}</Text>
        {scope.permitted.map((item) => (
          <View key={item} style={styles.bulletRow}>
            <Icon name="check" size={16} color={colors.success} />
            <Text style={[styles.bullet, { color: colors.text }]}>{item}</Text>
          </View>
        ))}
        <Text style={[styles.body, { color: colors.text }]} testID="android-agent-cross-app-limit">{ANDROID_AGENT_LIMITATION}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          For another app, Shelly prepares the text and opens the Android share sheet. You pick the app and tap Send. Nothing is sent until you confirm.
        </Text>
      </View>

      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="android-agent-browser">
        <Text style={[styles.cardTitle, { color: colors.text }]}>Browser agent</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          In the built-in browser, Shelly finds a button, link or field by its words, fills a form by label and waits for slow pages to load, so it needs fewer back-and-forth steps.
        </Text>
        {[
          'It presses a control or fills a field by its words: if several match, it lists them and does nothing until it knows which one.',
          'It waits up to 8 seconds for words or part of a web address to appear, then reads the page again.',
          'It still asks your yes before every press, typed field, send or submit. Passwords, payment fields, uploads and CAPTCHAs stay in your hands.',
        ].map((line) => (
          <View key={line} style={styles.bulletRow}>
            <Icon name="check" size={16} color={colors.success} />
            <Text style={[styles.bullet, { color: colors.text }]}>{line}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="android-agent-limits">
        <Text style={[styles.cardTitle, { color: colors.text }]}>What Android can stop</Text>
        {limits.map((limit) => (
          <View key={limit} style={styles.bulletRow}>
            <Icon name="info" size={16} color={colors.textSecondary} />
            <Text style={[styles.bullet, { color: colors.textSecondary }]}>{limit}</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  cardTitle: { ...TYPOGRAPHY.h3, fontWeight: '400', flexShrink: 1 },
  iconButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, minHeight: 48, minWidth: 48, paddingHorizontal: SPACING.sm, borderWidth: 1, borderRadius: 8 },
  actionText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 32 },
  rowLabel: { ...TYPOGRAPHY.bodySmall, fontWeight: '400', minWidth: 92 },
  rowValue: { ...TYPOGRAPHY.bodySmall, fontWeight: '400', flex: 1 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, paddingTop: SPACING.xs },
  noticeText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400', flex: 1 },
  body: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  bullet: { ...TYPOGRAPHY.bodySmall, fontWeight: '400', flex: 1 },
});
