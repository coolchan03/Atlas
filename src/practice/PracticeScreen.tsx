/**
 * The person's own practice: clients (leads to past), deadlines across clients, the setup checklist, a pricing helper,
 * and finding clients. Everything stays on the device; Atlas drafts and the person sends.
 */
import React, { useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute } from '@react-navigation/native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { SplitView, useSideBySide } from '../components/SplitView';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { CLIENT_STAGES, deadlinesSoon, dueWords, newClient } from './clients';
import { usePractice } from './practiceStore';
import { ClientDetail } from './ClientDetail';
import { ClientListTools } from './ClientListTools';
import { SHOW_ALL, filterClients } from './clientList';
import { clientMoneyLine, lastContact } from './clientWork';
import { TodayTab } from './TodayTab';
import { DeadlinesTab, FindClientsTab, PricingTab, SetupTab } from './PracticeTabs';
import { BusinessProfileTab } from './BusinessProfileTab';
import { SocialCalendarTab } from './SocialCalendarTab';
import { LeadQueueTab } from './LeadQueueTab';
import { BusinessToolkitTab } from './BusinessToolkitTab';
import { RecordsTab } from './RecordsTab';
import { TeamTab } from './TeamTab';
import { TemplateLibraryTab } from './TemplateLibraryTab';
import { AgendaTab } from './AgendaTab';
import { LettersTab } from '../letters/LettersTab';
import { useProjectStore } from '../stores/projectStore';
import { ProjectPinGate } from '../components/ProjectPinGate';

const TABS = [
  { id: 'today', label: 'Today' }, { id: 'clients', label: 'Clients' }, { id: 'deadlines', label: 'Deadlines' }, { id: 'find', label: 'Find clients' },
  { id: 'pricing', label: 'Pricing' }, { id: 'agenda', label: 'Calendar' }, { id: 'templates', label: 'Templates' }, { id: 'team', label: 'Team chat' }, { id: 'letters', label: 'Letters' }, { id: 'setup', label: 'Setup' },
] as const;
/** Tabs that belong to a Business project: saved profile, calendar with CSV export, lead queue and toolkit. */
const BUSINESS_TABS = [
  { id: 'records', label: 'Records' }, { id: 'profile', label: 'Business profile' }, { id: 'calendar', label: 'Social calendar' },
  { id: 'leads', label: 'Lead queue' }, { id: 'toolkit', label: 'Toolkit' },
] as const;
type Tab = typeof TABS[number]['id'] | typeof BUSINESS_TABS[number]['id'];

const ClientsTab: React.FC<{ projectId?: string; show: string | null }> = ({ projectId, show }) => {
  const styles = useThemedStyles(createStyles);
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(show);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState(SHOW_ALL);
  const shown = filterClients(clients, view);
  const now = Date.now();
  const next = new Map(deadlinesSoon(clients, now).map((d) => [d.client.id, d] as const).reverse());
  const add = () => {
    try { const c = newClient(name); if (!usePractice.getState().add(c, projectId)) throw new Error('The list is full.'); setName(''); setError(null); setView(SHOW_ALL); setOpen(c.id); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <View style={styles.box}>
      {projectId ? <MoveDeviceRecords projectId={projectId} /> : null}
      <TextInput value={name} onChangeText={setName} placeholder="Client or lead name" style={styles.input} accessibilityLabel="Client name" testID="practice-client-name" />
      <Button title="Add" onPress={add} disabled={!name.trim()} testID="practice-client-add" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ClientListTools projectId={projectId} clients={clients} view={view} onView={setView} />
      {clients.length > 0 && shown.length === 0 ? <Text style={styles.meta}>No client matches. Choose All or clear the search.</Text> : null}
      {clients.length === 0 ? <EmptyState icon="briefcase" title="No clients yet" body="Add a lead or a client above. Each one keeps its deadlines, time, intake and letters." testID="practice-empty" /> : null}
      {shown.map((c) => {
        const due = next.get(c.id);
        return (
          <View key={c.id} style={styles.card} testID={`practice-client-${c.id}`}>
            <TouchableOpacity onPress={() => setOpen(open === c.id ? null : c.id)} accessibilityRole="button" accessibilityState={{ expanded: open === c.id }} testID={`practice-open-${c.id}`}>
              <Text style={styles.name}>{c.name}</Text>
              <Text style={styles.meta}>{CLIENT_STAGES.find((s) => s.id === c.stage)?.label}{c.services.length ? `, ${c.services.join(', ')}` : ''}</Text>
              {due ? <Text style={due.days < 0 ? styles.late : styles.due}>{`${due.deadline.label} ${dueWords(due.days)}`}</Text> : null}
              {clientMoneyLine(c) ? <Text style={styles.meta} testID={`practice-money-${c.id}`}>{clientMoneyLine(c)}</Text> : null}
              {c.stage === 'active' && c.contactedAt ? <Text style={styles.meta}>{lastContact(c, now)}</Text> : null}
            </TouchableOpacity>
            {open === c.id ? <ClientDetail client={c} projectId={projectId} /> : null}
          </View>
        );
      })}
    </View>
  );
};

/**
 * My Practice records kept outside any project can be moved into this business project, so the business has one tracker.
 * Shown only while such records exist; moving asks once more before it changes anything.
 */
const MoveDeviceRecords: React.FC<{ projectId: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const count = usePractice((s) => s.clients.length);
  const [asking, setAsking] = useState(false);
  const [moved, setMoved] = useState<number | null>(null);
  if (moved !== null) return <Text style={styles.meta} testID="practice-move-done">{`Moved ${moved} ${moved === 1 ? 'client' : 'clients'} into this project.`}</Text>;
  if (!count) return null;
  const noun = count === 1 ? 'client' : 'clients';
  return (
    <View style={styles.card} testID="practice-move-offer">
      <Text style={styles.name}>{`My Practice has ${count} ${noun} outside this project.`}</Text>
      <Text style={styles.meta}>Move them here to keep this business in one place. They leave My Practice and stay with this project.</Text>
      {asking
        ? <Button title={`Move ${count} ${noun}`} onPress={() => setMoved(usePractice.getState().moveDeviceRecordsTo(projectId))} testID="practice-move-confirm" />
        : <Button title="Move them here" onPress={() => setAsking(true)} testID="practice-move-start" />}
    </View>
  );
};

const TabBody: React.FC<{ tab: Tab; projectId?: string; show: string | null; onOpen: (id: string) => void }> = ({ tab, projectId, show, onOpen }) => {
  switch (tab) {
    case 'today': return <TodayTab key={projectId ?? 'device'} projectId={projectId} onOpen={onOpen} />;
    case 'clients': return <ClientsTab projectId={projectId} show={show} />;
    case 'deadlines': return <DeadlinesTab projectId={projectId} />;
    case 'find': return <FindClientsTab projectId={projectId} />;
    case 'pricing': return <PricingTab />;
    case 'setup': return <SetupTab projectId={projectId} />;
    case 'agenda': return <AgendaTab projectId={projectId} />;
    case 'templates': return <TemplateLibraryTab projectId={projectId} />;
    case 'letters': return <LettersTab />;
    case 'team': return <TeamTab projectId={projectId} />;
    case 'records': return <RecordsTab key={projectId ?? 'device'} projectId={projectId} />;
    case 'profile': return <BusinessProfileTab projectId={projectId} />;
    case 'calendar': return <SocialCalendarTab projectId={projectId} />;
    case 'leads': return <LeadQueueTab projectId={projectId} />;
    default: return <BusinessToolkitTab projectId={projectId} />;
  }
};

/** The sections of a practice: chips above the page on a phone, a list down the side on a tablet or PC. */
const Sections: React.FC<{ tabs: ReadonlyArray<{ id: Tab; label: string }>; tab: Tab; onTab: (id: Tab) => void }> = ({ tabs, tab, onTab }) => {
  const styles = useThemedStyles(createStyles);
  const listed = useSideBySide();
  return (
    <View style={listed ? styles.list : styles.tabs}>
      {tabs.map((t) => (
        <TouchableOpacity key={t.id} onPress={() => onTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} style={[styles.tab, listed && styles.row, tab === t.id && styles.tabOn]} testID={`practice-tab-${t.id}`}>
          <Text style={tab === t.id ? styles.tabTextOn : styles.tabText}>{t.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

export const PracticeScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const route = useRoute<any>();
  const projectId = typeof route.params?.projectId === 'string' ? route.params.projectId : undefined;
  const project = useProjectStore((s) => projectId ? s.projects.find((p) => p.id === projectId) : undefined);
  // A business with records opens on what needs doing today; an empty one opens on Clients. A link can ask for any tab.
  const asked = typeof route.params?.tab === 'string' ? (route.params.tab as Tab) : undefined;
  const started = !!(project?.kind === 'business' && (project.practiceWorkspace?.clients.length || project.practiceWorkspace?.records?.length));
  const [tab, setTab] = useState<Tab>(asked ?? (started ? 'today' : 'clients'));
  useEffect(() => { if (asked) setTab(asked); }, [asked]);
  const [show, setShow] = useState<string | null>(null);
  const openClient = (id: string) => { setShow(id); setTab('clients'); };
  const isBusiness = project?.kind === 'business' && !!projectId;
  const tabs: ReadonlyArray<{ id: Tab; label: string }> = isBusiness ? [...TABS, ...BUSINESS_TABS] : TABS;
  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      {project && <ProjectPinGate projectId={project.id} />}
      <ScreenHeader title={project ? `${project.name} practice` : 'My practice'} />
      <SplitView testID="practice-screen" sideWidth={200} side={
        <Sections tabs={tabs} tab={tab} onTab={setTab} />
      }>
        <TabBody tab={tab} projectId={projectId} show={show} onOpen={openClient} />
      </SplitView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  box: { gap: SPACING.sm },
  tabs: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginBottom: SPACING.sm },
  tab: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  list: { gap: SPACING.xs },
  row: { borderRadius: 8, borderColor: 'transparent', paddingVertical: SPACING.sm },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  tabTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md },
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  due: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  late: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});
