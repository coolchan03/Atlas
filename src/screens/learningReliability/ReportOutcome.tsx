import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SPACING } from '../../constants';
import { useTheme } from '../../theme';
import type { LearnReport } from '../../learning/store';
import { recordReportOutcome } from '../../learning/reportOutcome';
import { sectionStyles as s } from './sectionStyles';

/** Under an open report: did it work when the person used it? Credits the lessons it used, and never verifies a fact. */
export const ReportOutcome: React.FC<{ agentId: string; topic: string; report: LearnReport }> = ({ agentId, topic, report }) => {
  const { colors } = useTheme();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  if (report.status === 'waiting') return null;
  if (report.outcome) {
    return (
      <Text accessibilityLiveRegion="polite" style={[s.small, { color: colors.textSecondary }]} testID={`report-outcome-${report.id}`}>
        You said this {report.outcome.worked ? 'worked' : 'did not work'} in practice{report.outcome.note ? `: ${report.outcome.note}` : '.'}
      </Text>
    );
  }
  const say = (worked: boolean) => () => {
    if (saving) return;
    setSaving(true);
    const recorded = recordReportOutcome(agentId, report.id, { topic, worked, note });
    if (!recorded) setSaving(false);
  };
  return (
    <View style={styles.box} testID={`report-outcome-${report.id}`}>
      <Text style={[s.small, { color: colors.textSecondary }]}>Did you use this? Your answer scores the lessons it was written with. It does not mark any fact as checked.</Text>
      <TextInput
        style={[s.input, { borderColor: colors.border, color: colors.text }]}
        value={note}
        onChangeText={setNote}
        placeholder="What happened (optional)"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="What happened when you used this report"
        testID={`report-outcome-note-${report.id}`}
      />
      <View style={s.row}>
        <TouchableOpacity disabled={saving} accessibilityState={{ disabled: saving, busy: saving }} onPress={say(true)} accessibilityRole="button" accessibilityLabel="It worked" testID={`report-worked-${report.id}`} style={[s.button, { borderColor: colors.primary }]}>
          <Text style={{ color: colors.primary }}>It worked</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={saving} accessibilityState={{ disabled: saving, busy: saving }} onPress={say(false)} accessibilityRole="button" accessibilityLabel="It did not work" testID={`report-failed-${report.id}`} style={[s.button, { borderColor: colors.primary }]}>
          <Text style={{ color: colors.primary }}>It did not work</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({ box: { gap: SPACING.sm } });
