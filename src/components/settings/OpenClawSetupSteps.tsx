import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TYPOGRAPHY, SPACING } from '../../constants';
import type { ThemeColors } from '../../theme';

/** The steps that make OpenClaw on the computer reachable from this app, shown in settings. */
const STEPS = [
  'On the Windows computer, turn on OpenClaw\'s chat endpoint: set gateway.http.endpoints.chatCompletions.enabled to true.',
  'Let the gateway listen on your home network, not only this computer. The Street-Advisory launcher binds to loopback by default, so check its gateway bind setting.',
  'Set a gateway token. Paste the same token into the Gateway token box above.',
  'Enter the computer\'s address, for example http://192.168.1.20:18789, then press Test connection.',
  'If you use the web app, the gateway must also allow the web app\'s address. That is set on the computer, not in this app.',
];

export function OpenClawSetupSteps({ colors }: { colors: ThemeColors }) {
  return (
    <View style={styles.box} testID="openclaw-setup-steps">
      <Text style={[TYPOGRAPHY.label, { color: colors.text }]}>Setup on your computer</Text>
      {STEPS.map((step, i) => (
        <Text key={i} style={[TYPOGRAPHY.bodySmall, { color: colors.textSecondary }]}>{`${i + 1}. ${step}`}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, padding: SPACING.md, borderRadius: 10 },
});
