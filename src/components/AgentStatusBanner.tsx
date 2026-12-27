import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { agentActivity, STOP_COOLDOWN_MS } from '../services/agentActivity';
import { ShellyArt } from '../assistant/ShellyArt';

/**
 * Shown while the agent is browsing or running code, with a Stop button. After Stop it says so for two minutes,
 * which is how long the agent is kept from browsing or running code again.
 */
export const AgentStatusBanner: React.FC = () => {
  const { colors } = useTheme();
  const active = useSyncExternalStore(agentActivity.subscribe, agentActivity.activeSnapshot);
  const [stoppedNote, setStoppedNote] = useState(false);

  useEffect(() => {
    if (!stoppedNote) return undefined;
    const t = setTimeout(() => setStoppedNote(false), STOP_COOLDOWN_MS);
    return () => clearTimeout(t);
  }, [stoppedNote]);

  if (active.length === 0 && !stoppedNote) return null;
  const stop = () => { agentActivity.stop(); setStoppedNote(true); };
  // Once Stop is pressed the banner says so at once, even while the cancelled call is still unwinding.
  const working = active.length > 0 && !stoppedNote;
  const text = working
    ? `Atlantis is working: ${active[0].summary}`
    : 'Atlantis stopped. It will not browse or run code for two minutes.';

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="agent-status">
        <ShellyArt size={24} variant={working ? 'desk' : 'sleeping'} decorative testID="agent-status-art" />
        <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>{text}</Text>
        {working && (
          <TouchableOpacity onPress={stop} accessibilityRole="button" accessibilityLabel="Stop Atlantis" style={styles.stop} testID="agent-stop">
            <Icon name="square" size={14} color={colors.error} />
            <Text style={[styles.stopText, { color: colors.error }]}>Stop</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: SPACING.lg, right: SPACING.lg, bottom: SPACING.xl },
  bar: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, padding: SPACING.md, gap: SPACING.sm },
  text: { flex: 1, ...TYPOGRAPHY.bodySmall },
  stop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, padding: SPACING.sm },
  stopText: { ...TYPOGRAPHY.bodySmall },
});
