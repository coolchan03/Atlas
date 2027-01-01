/** The live home widgets: each shows a short summary that updates as its data changes, and opens its screen on tap. */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { widgetStyles as w } from './widgetStyles';
import { SIZES } from '../../design/tokens';
import { useOfflineFeedStore } from '../../offlineFeed/feedStore';
import { useJobs } from '../../jobs/jobStore';
import { usePractice } from '../../practice/practiceStore';
import { useSchedule } from '../../schedule/store';
import { clientsSummary, feedSummary, jobsSummary, watchersSummary, type LiveSummary } from './liveWidgetData';

export type LiveKind = 'feed' | 'jobs' | 'clients' | 'watchers';
export const LIVE_KINDS: LiveKind[] = ['feed', 'jobs', 'clients', 'watchers'];
const OPEN_LABEL: Record<LiveKind, string> = { feed: 'Open the feed', jobs: 'Open applications', clients: 'Open my practice', watchers: 'Open watchers' };

function useLiveSummary(kind: LiveKind): LiveSummary {
  const feeds = useOfflineFeedStore((s) => s.feeds);
  const jobs = useJobs((s) => s.jobs);
  const clients = usePractice((s) => s.clients);
  const tasks = useSchedule((s) => s.tasks);
  if (kind === 'feed') return feedSummary(feeds);
  if (kind === 'jobs') return jobsSummary(jobs);
  if (kind === 'clients') return clientsSummary(clients);
  return watchersSummary(tasks);
}

export const LiveWidget: React.FC<{ kind: LiveKind; open: () => void }> = ({ kind, open }) => {
  const { colors } = useTheme();
  const s = useLiveSummary(kind);
  return (
    <TouchableOpacity onPress={open} accessibilityRole="button" accessibilityLabel={`${s.title}. ${OPEN_LABEL[kind]}`} testID={`home-live-${kind}`} style={[w.card, { borderColor: colors.border, minHeight: SIZES.touchTarget }]}>
      <Text style={[w.title, { color: colors.text }]} numberOfLines={1}>{s.title}</Text>
      {s.lines.map((line, i) => <Text key={`${kind}-${i}`} style={[w.detail, { color: colors.textSecondary }]} numberOfLines={1}>{line}</Text>)}
      <View style={w.link}><Text style={{ color: colors.primary }}>{OPEN_LABEL[kind]}</Text></View>
    </TouchableOpacity>
  );
};
