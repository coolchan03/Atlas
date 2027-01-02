/**
 * "Resume where you left off": a compact Home card with the unfinished work a person can pick up now.
 * It reads real state from the owning stores, stays hidden when nothing needs attention, and runs a
 * resume/retry only after a tap. Opening an item goes to the screen that owns it; nothing starts by itself.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../../design/tokens';
import { useChatStore } from '../../../stores/chatStore';
import { useProjectStore } from '../../../stores/projectStore';
import { useDownloadStore } from '../../../stores/downloadStore';
import { useJobAssistant } from '../../../jobs/assistant/assistantStore';
import { useOvernight } from '../../../overnight/overnight';
import { useSchedule } from '../../../schedule/store';
import { useOfflineSendQueue } from '../../../services/chat/offlineSendQueue';
import { readGenerationCheckpoint, type GenerationCheckpoint } from '../../../services/generationCheckpoint';
import { useWorkOverview } from '../../../workcenter/useWorkOverview';
import { runWorkItemAction } from '../../../workcenter/actions';
import { buildResumeItems, RESUME_CARD_LIMIT, type ResumeItem } from '../resumeWhereLeftOff';

export interface ResumeCardProps {
  navigation: { navigate: (screen: string, params?: object) => void };
  /** Read the unfinished-reply checkpoint again each time Home comes back into view. */
  focused?: boolean;
}

/** Live list of resumable items from the app's own stores. */
export function useResumeItems(focused = true): ResumeItem[] {
  const { items: workItems } = useWorkOverview();
  const conversations = useChatStore((state) => state.conversations);
  const projects = useProjectStore((state) => state.projects);
  const queuedSends = useOfflineSendQueue((state) => state.items);
  const packets = useJobAssistant((state) => state.packets);
  const downloads = useDownloadStore((state) => state.downloads);
  const overnightStatus = useOvernight((state) => state.status);
  const overnightSteps = useOvernight((state) => state.steps);
  const scheduledTasks = useSchedule((state) => state.tasks);
  const [checkpoint, setCheckpoint] = useState<GenerationCheckpoint | null>(null);

  useEffect(() => {
    if (!focused) return;
    let alive = true;
    readGenerationCheckpoint()
      .then((saved) => { if (alive) setCheckpoint(saved ?? null); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [focused]);

  return useMemo(() => buildResumeItems({
    workItems,
    conversations,
    projects,
    checkpoint,
    queuedSends,
    packets,
    downloads,
    overnight: { status: overnightStatus, steps: overnightSteps },
    scheduledTasks,
  }), [workItems, conversations, projects, checkpoint, queuedSends, packets, downloads, overnightStatus, overnightSteps, scheduledTasks]);
}

export const ResumeCard: React.FC<ResumeCardProps> = ({ navigation, focused = true }) => {
  const { colors, shape } = useTheme();
  const items = useResumeItems(focused);
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  if (!items.length) return null;
  const shown = expanded ? items : items.slice(0, RESUME_CARD_LIMIT);

  const press = async (item: ResumeItem) => {
    if (busyRef.current || busyId) return;
    setNote(null);
    if (item.work) {
      busyRef.current = item.id;
      setBusyId(item.id);
      try {
        const outcome = await runWorkItemAction(item.work.item, item.work.kind);
        if (mounted.current) setNote(outcome.note ?? null);
      } catch (error) {
        if (mounted.current) {
          setNote(error instanceof Error ? error.message : 'Could not resume this item. Open Work center to try again.');
        }
      } finally {
        busyRef.current = null;
        if (mounted.current) setBusyId(null);
      }
      return;
    }
    if (item.open) navigation.navigate(item.open.screen, item.open.params);
  };

  return (
    <View
      testID="home-resume"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Resume where you left off</Text>
        <Pressable
          testID="home-resume-work-center"
          onPress={() => navigation.navigate('WorkCenter')}
          accessibilityRole="button"
          accessibilityLabel="Open Work center"
          style={styles.headerAction}
        >
          <Text style={[styles.link, { color: colors.primary }]}>Work center</Text>
        </Pressable>
      </View>
      {shown.map((item) => (
        <View key={item.id} style={styles.row} testID={`home-resume-item-${item.id}`}>
          <Icon name={item.icon} size={SIZES.icon.md} color={item.tone === 'error' ? colors.error : colors.primary} />
          <Pressable
            testID={`home-resume-open-${item.id}`}
            style={styles.info}
            onPress={() => { const to = item.open ?? { screen: 'WorkCenter' }; navigation.navigate(to.screen, to.params); }}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.title}`}
          >
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} testID={`home-resume-title-${item.id}`}>{item.title}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>{item.meta}</Text>
          </Pressable>
          <Pressable
            testID={`home-resume-action-${item.id}`}
            onPress={() => { void press(item); }}
            disabled={busyId !== null}
            accessibilityRole="button"
            accessibilityLabel={`${item.actionLabel}: ${item.title}`}
            accessibilityState={{ disabled: busyId !== null, busy: busyId === item.id }}
            style={({ pressed }) => [
              styles.action,
              { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceHover : colors.background },
              busyId !== null && styles.disabled,
            ]}
          >
            <Text style={[styles.actionText, { color: busyId !== null ? colors.textMuted : colors.primary }]}>
              {busyId === item.id ? 'Working…' : item.actionLabel}
            </Text>
          </Pressable>
        </View>
      ))}
      {items.length > RESUME_CARD_LIMIT && (
        <Pressable
          testID="home-resume-toggle"
          onPress={() => setExpanded((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? 'Show fewer items' : `Show all ${items.length} items`}
          style={styles.toggle}
        >
          <Text style={[styles.link, { color: colors.primary }]}>{expanded ? 'Show fewer' : `Show all ${items.length}`}</Text>
        </Pressable>
      )}
      {!!note && <Text testID="home-resume-note" accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>{note}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, paddingVertical: SPACING.sm, marginBottom: SPACING.md, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md },
  heading: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  headerAction: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  link: { ...TYPOGRAPHY.label },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget + 8 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.bodySmall },
  action: { borderWidth: 1, borderRadius: radius('pill', 12), paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  actionText: { ...TYPOGRAPHY.label },
  disabled: { opacity: 0.6 },
  toggle: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.md },
  note: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs },
});
