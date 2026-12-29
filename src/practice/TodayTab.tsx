/** What needs doing today: deadlines, unpaid invoices, time not yet invoiced and lead follow-ups, across clients. */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { leadsOf, useLeads } from '../leads/leadStore';
import { dayText, deadlinesSoon, dueWords, duration, lineCents, money, unbilled, unpaid } from './clients';
import { usePractice } from './practiceStore';

export const TodayTab: React.FC<{ projectId?: string; onOpen: (clientId: string) => void }> = ({ projectId, onOpen }) => {
  const styles = useThemedStyles(createStyles);
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const leads = useLeads((s) => leadsOf(s.byProject, projectId));
  const now = Date.now();
  const today = dayText(now);
  const due = deadlinesSoon(clients, now, 7);
  const owed = unpaid(clients);
  const toBill = clients.map((c) => ({ c, minutes: c.billing === 'hourly' ? unbilled(c).reduce((s, h) => s + h.minutes, 0) : 0 })).filter((x) => x.minutes);
  const followUps = leads.filter((l) => l.nextStep && l.nextStepDue && l.nextStepDue <= today && l.queueStatus !== 'signed' && l.queueStatus !== 'not-a-fit');

  const card = ({ id, title, empty, rows }: { id: string; title: string; empty: string; rows: React.ReactNode[] }) => (
    <View style={styles.card} testID={`today-${id}`}>
      <Text style={styles.title}>{title}</Text>
      {rows.length ? rows : <Text style={styles.meta}>{empty}</Text>}
    </View>
  );
  const row = (row_: { key: string; clientId: string; text: string; late?: boolean }) => (
    <TouchableOpacity key={row_.key} onPress={() => onOpen(row_.clientId)} accessibilityRole="button" testID={`today-row-${row_.key}`}>
      <Text style={row_.late ? styles.late : styles.text}>{row_.text}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={styles.grid} testID="practice-today">
      {card({ id: 'due', title: 'Due this week', empty: 'No deadlines in the next 7 days.', rows: due.map((d) => row({ key: d.deadline.id, clientId: d.client.id, text: `${d.client.name}: ${d.deadline.label} (${dueWords(d.days)})`, late: d.days < 0 })) })}
      {card({ id: 'owed', title: `Owed to you: ${money(owed.reduce((s, o) => s + o.invoice.cents, 0))}`, empty: 'No unpaid invoices.', rows: owed.map((o) => row({ key: o.invoice.id, clientId: o.client.id, text: `${o.client.name}: ${money(o.invoice.cents)}, sent ${dayText(o.invoice.day)}` })) })}
      {card({ id: 'unbilled', title: 'Time to invoice', empty: 'All logged time is invoiced.', rows: toBill.map((x) => row({ key: x.c.id, clientId: x.c.id, text: `${x.c.name}: ${duration(x.minutes)}, ${money(lineCents(x.minutes, x.c.feeCents))}` })) })}
      {card({ id: 'leads', title: 'Lead follow-ups', empty: 'No follow-ups due.', rows: followUps.map((l) => <Text key={l.id} style={styles.text}>{`${l.title}: ${l.nextStep} (${l.nextStepDue})`}</Text>) })}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  card: { flexGrow: 1, flexBasis: 260, padding: SPACING.md, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  title: { ...TYPOGRAPHY.label, color: colors.textMuted },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  late: { ...TYPOGRAPHY.body, color: colors.error },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});
