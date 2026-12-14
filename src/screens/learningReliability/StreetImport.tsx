import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { pickFolderAndImportStreet, pickZipAndImportStreet } from '../../learning/streetImportZip';
import { sectionStyles as s } from './sectionStyles';

type Picker = (agentId: string, topic: string) => Promise<string | null>;

/** Brings in what Street Advisory learned, read straight from its own folder or a ZIP of it, into this subject. */
export const StreetImport: React.FC<{ agentId: string; topic: string; disabled?: boolean }> = ({ agentId, topic, disabled }) => {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const run = (pickFrom: Picker) => async () => {
    setBusy(true);
    try { const said = await pickFrom(agentId, topic); if (said) Alert.alert('Street Advisory added', said); }
    catch (e) { Alert.alert('Nothing was imported', String((e as Error)?.message || e)); }
    finally { setBusy(false); }
  };
  const off = busy || disabled || !topic.trim();
  const tone = { color: off ? colors.textMuted : colors.primary };
  return (
    <View style={s.card} testID="street-import">
      <Text style={[s.note, { color: colors.textSecondary }]}>
        Pick the Street Advisory folder as it is, or a ZIP of it, or the knowledge ZIP from Street's dashboard. Nothing in Street Advisory changes. Its accepted findings and market facts arrive unverified for your review, its formulas, method and guides become lessons, and its approved questions join the bank. Picking the same files again adds nothing twice.
      </Text>
      <View style={s.row}>
        <TouchableOpacity onPress={run(pickFolderAndImportStreet)} disabled={off} accessibilityRole="button" testID="street-import-folder" style={[s.button, { borderColor: colors.primary }]}>
          <Text style={tone}>{busy ? 'Working…' : 'Pick the Street Advisory folder'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={run(pickZipAndImportStreet)} disabled={off} accessibilityRole="button" testID="street-import-pick" style={[s.button, { borderColor: colors.primary }]}>
          <Text style={tone}>Open a ZIP</Text>
        </TouchableOpacity>
        {busy && <ActivityIndicator color={colors.primary} />}
      </View>
      {!topic.trim() && <Text style={[s.small, { color: colors.textMuted }]}>Set this subject's task first: the knowledge is filed under it.</Text>}
    </View>
  );
};
