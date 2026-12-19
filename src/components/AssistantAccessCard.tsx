import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, AppState, PermissionsAndroid, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { hasAllFiles, requestAllFiles, workspaceDir } from '../atlasTools/deviceTools';
import { FONT_SIZE, SPACING } from '../constants';

const accessStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1 },
  rowText: { flex: 1, paddingRight: SPACING.sm },
  label: { fontSize: FONT_SIZE.body, fontWeight: '400' },
  desc: { fontSize: FONT_SIZE.small },
  outline: { borderWidth: 1 },
  allowButton: { borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: 6 },
  card: { borderRadius: 10, padding: 14, marginBottom: 14 },
  cardTitle: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  cardNote: { fontSize: FONT_SIZE.compact, lineHeight: 18, marginTop: SPACING.xs, marginBottom: 6 },
  workspace: { fontSize: FONT_SIZE.small, marginTop: SPACING.sm },
  onRow: { flexDirection: 'row', alignItems: 'center' as const },
  onText: { marginLeft: 6 },
});


/** Settings: what the assistant may reach on this phone. */
export function AssistantAccessCard() {
  const { colors } = useTheme();
  const [files, setFiles] = useState(false);
  const [cal, setCal] = useState(false);
  const [ws, setWs] = useState('');
  const refresh = useCallback(async () => {
    setFiles(await hasAllFiles());
    setCal(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALENDAR));
    setWs(await workspaceDir().catch(() => ''));
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  const row = (label: string, access: { on: boolean; action: () => void; desc: string }) => {
    const { on, action, desc } = access;
    return (
    <View style={[accessStyles.row, { borderTopColor: colors.border }]}>
      <View style={accessStyles.rowText}>
        <Text style={[{ color: colors.text }, accessStyles.label]}>{label}</Text>
        <Text style={[{ color: colors.textSecondary }, accessStyles.desc]}>{desc}</Text>
      </View>
      {on ? (
        <View style={accessStyles.onRow}>
          <Icon name="check" size={14} color={colors.primary} />
          <Text style={[{ color: colors.primary }, accessStyles.onText]}>On</Text>
        </View>
      ) : (
        <TouchableOpacity onPress={action} style={[accessStyles.outline, { borderColor: colors.primary }, accessStyles.allowButton]}>
          <Text style={{ color: colors.primary }}>Allow</Text>
        </TouchableOpacity>
      )}
    </View>
    );
  };
  return (
    <View style={[{ backgroundColor: colors.surface }, accessStyles.card]}>
      <Text style={[{ color: colors.text }, accessStyles.cardTitle]}>Assistant access</Text>
      <Text style={[{ color: colors.textSecondary }, accessStyles.cardNote]}>
        What agents with file/calendar tools (like Phone Assistant) can reach. Everything stays on the phone; changes always ask you first.
      </Text>
      {row('All files access', { on: files, action: () => requestAllFiles(), desc: 'Read and edit your documents anywhere on the phone. Without it, agents only use their own folder.' })}
      {row('Calendar', { on: cal, action: async () => { await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALENDAR); refresh(); }, desc: 'Read your events. Adding an event opens the calendar for you to save.' })}
      <Text style={[{ color: colors.textMuted }, accessStyles.workspace]}>Workspace folder: {ws}</Text>
    </View>
  );
}
