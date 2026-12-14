import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { pickAndImportStreet } from '../../learning/streetImportZip';
import { sectionStyles as s } from './sectionStyles';

/** Brings in what Street Advisory learned, from the zip its "Export for Atlas" makes, into this subject. */
export const StreetImport: React.FC<{ agentId: string; topic: string; disabled?: boolean }> = ({ agentId, topic, disabled }) => {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { const said = await pickAndImportStreet(agentId, topic); if (said) Alert.alert('Street Advisory added', said); }
    catch (e) { Alert.alert('Nothing was imported', String((e as Error)?.message || e)); }
    finally { setBusy(false); }
  };
  const off = busy || disabled || !topic.trim();
  return (
    <View style={s.card} testID="street-import">
      <Text style={[s.note, { color: colors.textSecondary }]}>
        On the Street Advisory drive, run Maintenance, then EXPORT-STREET-FOR-ATLAS. Pick the zip it makes. Its findings and market facts arrive unverified for your review, its formulas, method and guides become lessons, and its approved questions join the bank. Opening the same zip again adds nothing twice.
      </Text>
      <View style={s.row}>
        <TouchableOpacity onPress={run} disabled={off} accessibilityRole="button" testID="street-import-pick" style={[s.button, { borderColor: colors.primary }]}>
          <Text style={{ color: off ? colors.textMuted : colors.primary }}>{busy ? 'Working…' : 'Open a Street Advisory export'}</Text>
        </TouchableOpacity>
        {busy && <ActivityIndicator color={colors.primary} />}
      </View>
      {!topic.trim() && <Text style={[s.small, { color: colors.textMuted }]}>Set this subject's task first: the knowledge is filed under it.</Text>}
    </View>
  );
};
