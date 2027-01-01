import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { pickFolderAndImportAdvisory, pickZipAndImportAdvisory } from '../../learning/advisoryImportZip';
import { sectionStyles as s } from './sectionStyles';

type Picker = (agentId: string, topic: string) => Promise<string | null>;

/** Brings in what the earlier advisory app learned, read straight from its own folder or a ZIP of it, into this subject. */
export const AdvisoryImport: React.FC<{ agentId: string; topic: string; disabled?: boolean }> = ({ agentId, topic, disabled }) => {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const run = (pickFrom: Picker) => async () => {
    setBusy(true);
    try { const said = await pickFrom(agentId, topic); if (said) Alert.alert('Earlier advisory app added', said); }
    catch (e) { Alert.alert('Nothing was imported', String((e as Error)?.message || e)); }
    finally { setBusy(false); }
  };
  const off = busy || disabled || !topic.trim();
  const tone = { color: off ? colors.textMuted : colors.primary };
  return (
    <View style={s.card} testID="advisory-import">
      <Text style={[s.note, { color: colors.textSecondary }]}>
        Pick the earlier advisory app folder as it is, or a ZIP of it, or the knowledge ZIP from the app's dashboard. Nothing in the earlier advisory app changes. Its accepted findings and market facts arrive unverified for your review, its formulas, method and guides become lessons, and its approved questions join the bank. Picking the same files again adds nothing twice.
      </Text>
      <View style={s.row}>
        <TouchableOpacity onPress={run(pickFolderAndImportAdvisory)} disabled={off} accessibilityRole="button" accessibilityLabel={busy ? 'Importing earlier advisory app folder' : 'Pick the earlier advisory app folder'} accessibilityState={{ disabled: off, busy }} testID="advisory-import-folder" style={[s.button, { borderColor: off ? colors.border : colors.primary }]}>
          <Text style={tone}>{busy ? 'Working…' : 'Pick the earlier advisory app folder'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={run(pickZipAndImportAdvisory)} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: off, busy }} testID="advisory-import-pick" style={[s.button, { borderColor: off ? colors.border : colors.primary }]} accessibilityLabel={"Open a ZIP"} >
          <Text style={tone}>Open a ZIP</Text>
        </TouchableOpacity>
        {busy && <ActivityIndicator color={colors.primary} accessibilityLabel="Importing" />}
      </View>
      {!topic.trim() && <Text style={[s.small, { color: colors.textMuted }]}>Set this subject's task first: the knowledge is filed under it.</Text>}
    </View>
  );
};
