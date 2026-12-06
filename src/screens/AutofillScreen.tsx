import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { PROFILE_KEYS, PROFILE_LABELS, useAutofillProfile, type ProfileKey } from '../services/browser/autofillProfile';

export const AutofillScreen: React.FC = () => {
  const { colors } = useTheme();
  const profile = useAutofillProfile((st) => st.profile);
  const setField = useAutofillProfile((st) => st.setField);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="autofill-screen">
      <ScreenHeader title="Autofill profile" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.description, { color: colors.textSecondary }]}>
          Atlas fills an empty form field with these, only after you allow each one. Leave out anything you do not want filled. Nothing here is sent anywhere by itself.
        </Text>
        {PROFILE_KEYS.map((key: ProfileKey) => (
          <View key={key} style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{PROFILE_LABELS[key]}</Text>
            <TextInput
              value={profile[key]}
              onChangeText={(v) => setField(key, v)}
              autoCorrect={false}
              style={[styles.input, { borderColor: colors.border, color: colors.text }]}
              testID={`autofill-${key}`}
            />
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md },
  description: { ...TYPOGRAPHY.bodySmall },
  field: { gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta },
  input: { borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
});
