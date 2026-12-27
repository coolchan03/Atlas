/**
 * Android Agent Mode: phone and background restrictions, saved job recovery, Stop/Resume, checkpoints and honest
 * limits. It is one screen on phones and two columns on a tablet or unfolded foldable. Route wiring lives in the app
 * navigator; this component only reads the long-run store and probes Android.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { ActionGateNotice } from '../components/ActionGate';
import { useScreenGuard } from '../platform/actionReadiness';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { SPACING } from '../constants';
import { useTheme } from '../theme';
import { useLongRuns } from '../longrun/store';
import { readAndroidWorkJob, type AndroidWorkJobRecord } from '../platform/androidWorkJob';
import {
  probeAndroidAgentEnvironment, UNKNOWN_ANDROID_ENVIRONMENT, type AndroidAgentEnvironment,
} from './androidAgentJob';
import { AndroidAgentStatusPanel } from './AndroidAgentStatusPanel';
import { AndroidAgentJobsPanel } from './AndroidAgentJobsPanel';

export interface AndroidAgentModeScreenProps {
  /** True when the screen is shown inside another screen or pane. */
  embedded?: boolean;
}

export const AndroidAgentModeScreen: React.FC<AndroidAgentModeScreenProps> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const { twoPane } = useLayoutClass();
  const jobs = useLongRuns((state) => state.jobs);
  const [environment, setEnvironment] = useState<AndroidAgentEnvironment>(UNKNOWN_ANDROID_ENVIRONMENT);
  const [nativeRecord, setNativeRecord] = useState<AndroidWorkJobRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const screenGuard = useScreenGuard('AndroidAgentMode');

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [nextEnvironment, record] = await Promise.all([
        probeAndroidAgentEnvironment(),
        readAndroidWorkJob().catch(() => null),
      ]);
      setEnvironment(nextEnvironment);
      setNativeRecord(record);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener('change', () => { void refresh(); });
    return () => subscription.remove();
  }, [refresh]);

  const statusPanel = (
    <AndroidAgentStatusPanel
      environment={environment}
      onRefresh={() => { void refresh(); }}
      refreshing={refreshing}
    />
  );
  const jobsPanel = (
    <AndroidAgentJobsPanel
      jobs={jobs}
      nativeRecord={nativeRecord}
      environment={environment}
      onRefresh={refresh}
    />
  );

  if (screenGuard.checked && !screenGuard.allowed) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="android-agent-mode-screen">
        {!embedded && <ScreenHeader title="Android Agent Mode" />}
        <View style={styles.content}>
          <ActionGateNotice message={screenGuard.notice || screenGuard.reason} testID="android-agent-mode-blocked" />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="android-agent-mode-screen">
      {!embedded && <ScreenHeader title="Android Agent Mode" />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {twoPane ? (
          <View style={styles.twoPane} testID="android-agent-two-pane">
            <View style={styles.pane}>{statusPanel}</View>
            <View style={styles.pane}>{jobsPanel}</View>
          </View>
        ) : (
          <View style={styles.single} testID="android-agent-single-pane">
            {statusPanel}
            {jobsPanel}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xl * 2 },
  single: { gap: SPACING.md, width: '100%', maxWidth: 760, alignSelf: 'center' },
  twoPane: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  pane: { flex: 1 },
});
