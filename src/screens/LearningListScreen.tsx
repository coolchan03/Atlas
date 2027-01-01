import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenBackground } from '../components/ScreenBackground';
import { ScreenHeader } from '../components/ScreenHeader';
import { useWideLayout } from '../hooks/useWideLayout';
import { Card } from '../components';
import { NO_AGENT } from '../learning/agents';
import { defaultLearnConfig, useLearningStore } from '../learning/store';
import { isLearning } from '../learning/engine';
import { ShellyArt } from '../assistant/ShellyArt';

/** Teach the AI, as a list of subjects like Projects: each is a card that opens its own page. */
export const LearningListScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const wide = useWideLayout(920);
  const experts = useLearningStore((s) => s.experts);
  const state = useLearningStore((s) => s.state);
  const config = useLearningStore((s) => s.config);
  const addExpert = useLearningStore((s) => s.addExpert);
  const removeExpert = useLearningStore((s) => s.removeExpert);
  const [name, setName] = useState('');
  const subjects = [{ id: NO_AGENT, name: 'General' }, ...experts];
  const learning = isLearning();

  const remove = (id: string, label: string) => {
    if (isLearning()) { Alert.alert('Learning is running', 'Stop it first, then delete the subject.'); return; }
    Alert.alert(`Delete ${label}?`, 'Its task, reports and lessons are removed. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removeExpert(id) },
    ]);
  };

  const add = () => {
    if (!name.trim()) return;
    const id = addExpert(name);
    setName('');
    navigation.navigate('Learning', { agentId: id });
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      <ScreenBackground screenKey="Learning" />
      {!embedded && <ScreenHeader title="Teach the AI" left={
        <TouchableOpacity onPress={() => navigation.navigate('LearningReliability')} style={styles.symbol} accessibilityRole="button" accessibilityLabel="Learning reliability: evidence, mistakes and review" testID="learning-reliability-dashboard">
          <Icon name="check-square" size={20} color={colors.text} />
        </TouchableOpacity>
      } />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, wide.column]}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Each subject learns on its own, so one never blurs into another. Open a subject to set its task and sources, run it and read what it learned. A chat uses the lessons of the subject it is about.
        </Text>
        {learning && <Text style={[styles.note, { color: colors.primary }]} testID="learning-running">Learning is running now.</Text>}
        {subjects.map((subject) => {
          const st = state[subject.id];
          const cfg = { ...defaultLearnConfig(), ...(config[subject.id] || {}) };
          const reports = st?.totalReports ?? 0;
          return (
            <Card key={subject.id} style={styles.card}>
              <View style={styles.cardRow}>
                <TouchableOpacity onPress={() => navigation.navigate('Learning', { agentId: subject.id })} testID={`subject-${subject.id}`} accessibilityRole="button" accessibilityLabel={`Open ${subject.name}`} style={styles.cardMain}>
                  <View style={styles.cardHead}>
                    <Text style={[styles.name, { color: colors.text }]}>{subject.name}</Text>
                    <Icon name="chevron-right" size={18} color={colors.textMuted} />
                  </View>
                  <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>{cfg.topic.trim() || 'No task yet. Open it to describe what to become an expert at.'}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>Round {st?.round ?? 0} · {reports} {reports === 1 ? 'report' : 'reports'}</Text>
                </TouchableOpacity>
                {subject.id !== NO_AGENT && (
                  <TouchableOpacity onPress={() => remove(subject.id, subject.name)} style={styles.deleteButton} accessibilityRole="button" accessibilityLabel={`Delete ${subject.name}`} testID={`delete-subject-${subject.id}`}>
                    <Icon name="trash-2" size={18} color={colors.error} />
                  </TouchableOpacity>
                )}
              </View>
            </Card>
          );
        })}
        {experts.length === 0 && (
          <View style={styles.emptyArt}>
            <ShellyArt size={88} variant="learning" testID="shelly-learning-art" />
          </View>
        )}
        {experts.length === 0 && <Text style={[styles.note, { color: colors.textSecondary }]} testID="no-experts-hint">No subjects yet besides General. Type one below (Taxes, Law, Psychology) so the AI learns one field at a time.</Text>}
        <View style={styles.row}>
          <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={name} onChangeText={setName}
            placeholder="New subject, e.g. Taxes, Law, Psychology" placeholderTextColor={colors.textMuted} testID="new-expert-input" onSubmitEditing={add} accessibilityLabel="New subject name" returnKeyType="done" />
          <TouchableOpacity onPress={add} disabled={!name.trim()} accessibilityRole="button" accessibilityState={{ disabled: !name.trim() }} style={[styles.add, { borderColor: colors.primary }, !name.trim() && styles.dim]} testID="new-expert-add" accessibilityLabel={"Add subject"} >
            <Text style={{ color: colors.primary }}>Add subject</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  symbol: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', marginRight: SPACING.sm },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2 + SPACING.lg },
  note: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.md },
  card: { marginBottom: SPACING.md },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  cardMain: { flex: 1 },
  deleteButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', marginLeft: SPACING.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall, marginTop: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.md },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm + SPACING.xxs, paddingVertical: SPACING.sm, minHeight: SIZES.touchTarget },
  add: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md + SPACING.xxs, paddingVertical: SPACING.sm + SPACING.xxs, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  dim: { opacity: 0.5 },
  emptyArt: { alignItems: 'center', marginBottom: SPACING.md },
});
