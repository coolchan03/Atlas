/**
 * The person's job wishes: pay, roles, places and the way they work. Saved on this device as they type.
 */
import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { nextIntakeQuestions } from './intakeQuestions';
import { EMPTY_PREFERENCES, WORK_PLACE_LABEL, WORK_STYLE_TRAITS, WorkPlace, hasEnoughToMatch, togglePlace, useJobPreferences, type JobPreferences } from './jobPreferences';

const PLACES: WorkPlace[] = ['remote', 'hybrid', 'onsite'];

export const JobPreferencesCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const saved = useJobPreferences((s) => s.preferences);
  const save = useJobPreferences((s) => s.save);
  const set = (patch: Partial<JobPreferences>) => save({ ...(saved ?? EMPTY_PREFERENCES), ...patch });
  return (
    <View style={styles.card} testID="job-preferences">
      <Text style={styles.title}>What you want from a job</Text>
      <Text style={styles.hint}>Saved on this device. The roles list and the job chat use it.</Text>
      {nextIntakeQuestions(saved, '').slice(0, 1).map((q) => (
        <View key={q.field} style={styles.traitBlock}>
          <Text style={styles.hint} testID="job-pref-next-question">{q.text}</Text>
          {q.choices.length > 0 ? (
            <View style={styles.row}>
              {q.choices.map((choice) => (
                <TouchableOpacity key={choice.label} onPress={() => set(choice.apply(saved))}
                  accessibilityRole="button" testID={`job-quiz-choice-${choice.label.toLowerCase().replace(/[^a-z]+/g, '-')}`}
                  style={styles.chip}>
                  <Text style={styles.chipText}>{choice.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>
      ))}
      <TextInput value={saved.roles} onChangeText={(roles) => set({ roles })} placeholder="Roles, for example: nurse, project manager"
        style={styles.input} accessibilityLabel="Roles you want" testID="job-pref-roles" />
      <TextInput value={saved.locations} onChangeText={(locations) => set({ locations })} placeholder="Places, for example: Leeds, or anywhere in the UK"
        style={styles.input} accessibilityLabel="Places you want to work" testID="job-pref-locations" />
      <TextInput value={saved.minimumPay} onChangeText={(minimumPay) => set({ minimumPay })} placeholder="Lowest yearly pay you will take (optional)"
        keyboardType="numeric" style={styles.input} accessibilityLabel="Lowest yearly pay" testID="job-pref-pay" />
      <View style={styles.row}>
        {PLACES.map((place) => {
          const on = saved.places.includes(place);
          return (
            <TouchableOpacity key={place} onPress={() => set({ places: togglePlace(saved.places, place) })}
              accessibilityRole="checkbox" accessibilityState={{ checked: on }} testID={`job-pref-${place}`}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{WORK_PLACE_LABEL[place]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {WORK_STYLE_TRAITS.map((trait) => (
        <View key={trait.key} style={styles.traitBlock}>
          <Text style={styles.hint}>{trait.label}</Text>
          <View style={styles.row}>
            {trait.options.map((option) => {
              const on = saved.workStyle?.[trait.key] === option.value;
              return (
                <TouchableOpacity key={option.value} onPress={() => set({ workStyle: { ...saved.workStyle, [trait.key]: option.value } })}
                  accessibilityRole="radio" accessibilityState={{ checked: on }} testID={`job-style-${trait.key}-${option.value}`}
                  style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
      <Button title="Clear" variant="outline" size="small" onPress={() => save(EMPTY_PREFERENCES)} testID="job-pref-clear" />
      {!hasEnoughToMatch(saved) ? <Text style={styles.hint}>Add a role or a way of working to get matching roles.</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 16 },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { ...TYPOGRAPHY.meta, color: colors.text },
  traitBlock: { gap: SPACING.xs },
  chipTextOn: { color: colors.background },
});
