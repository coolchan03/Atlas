import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { PROFILE_KEYS, PROFILE_LABELS, useAutofillProfile, type ProfileKey } from '../services/browser/autofillProfile';

/** The autofill fields. They live inside About you, which is the one place for what Atlantis knows about you. */
export const AutofillFields: React.FC = () => {
  const { colors } = useTheme();
  const profile = useAutofillProfile((st) => st.profile);
  const setField = useAutofillProfile((st) => st.setField);

  return (
    <View style={styles.section} testID="autofill-fields">
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Autofill for web forms</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Atlantis fills an empty form field with these, only after you allow each one. Leave out anything you do not want filled. Nothing here is sent anywhere by itself.
      </Text>
      {PROFILE_KEYS.map((key: ProfileKey) => (
        <View key={key} style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{PROFILE_LABELS[key]}</Text>
          <TextInput accessibilityLabel={PROFILE_LABELS[key]}
            value={profile[key]}
            onChangeText={(v) => setField(key, v)}
            autoCorrect={false}
            maxLength={200}
            keyboardType={key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : 'default'}
            autoCapitalize={key === 'email' ? 'none' : 'words'}
            style={[styles.input, { borderColor: colors.border, color: colors.text }]}
            testID={`autofill-${key}`}
          />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: SPACING.md },
  heading: { ...TYPOGRAPHY.h2 },
  description: { ...TYPOGRAPHY.bodySmall },
  field: { gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta },
  input: { borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
});
