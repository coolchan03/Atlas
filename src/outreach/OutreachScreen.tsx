import React, { useState } from 'react';
import {
  Clipboard, Linking, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { NavigationRouteContext } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores/appStore';
import { usePractice } from '../practice/practiceStore';
import { draftOutreach } from '../practice/practiceWriting';
import {
  PROSPECT_STAGES, canSend, isEmail, mailtoLink, outreachSummary, setStage, stageLabel, type Prospect, type ProspectStage,
} from './outreach';
import { prospectsOf, useOutreach } from './outreachStore';

const errorText = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

interface CardProps {
  prospect: Prospect;
  busy: boolean;
  onDraft: (p: Prospect) => void;
  onChange: (p: Prospect) => void;
  onNote: (text: string) => void;
}

const ProspectCard: React.FC<CardProps> = ({ prospect: p, busy, onDraft, onChange, onNote }) => {
  const { colors } = useTheme();
  const field = [styles.field, { borderColor: colors.border, color: colors.text }];
  const move = (stage: ProspectStage) => onChange(setStage(p, stage));
  const copy = () => { Clipboard.setString(p.draft); onNote('Message copied. Paste it into your email and send it yourself.'); };
  const openMail = async () => {
    if (!isEmail(p.email)) { onNote('Add a valid email address before opening the mail app.'); return; }
    try {
      await Linking.openURL(mailtoLink(p));
      onNote('Mail app opened. Atlantis did not send it. Mark it as sent after you send it.');
    } catch {
      Clipboard.setString(p.draft);
      onNote('No mail app answered. The message was copied instead.');
    }
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`outreach-card-${p.id}`}>
      <Text style={[styles.name, { color: colors.text }]}>{p.name}{p.company ? ` · ${p.company}` : ''}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{`${stageLabel(p.stage)}${p.email ? ` — ${p.email}` : ''}`}</Text>
      {p.source ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Source: ${p.source}`}</Text> : null}
      {p.notes ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{p.notes}</Text> : null}
      {p.stage === 'opt_out' ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>Opted out. No drafts or email for this person.</Text>
      ) : (
        <>
          {p.draft ? (
            <>
              <TextInput
                value={p.subject}
                onChangeText={(t) => onChange({ ...p, subject: t, updatedAt: Date.now() })}
                placeholder="Subject"
                placeholderTextColor={colors.textSecondary}
                style={field}
                testID={`outreach-subject-${p.id}`}
              />
              <TextInput
                value={p.draft}
                onChangeText={(t) => onChange({ ...p, draft: t, updatedAt: Date.now() })}
                multiline
                style={[field, styles.multi]}
                accessibilityLabel={`Message to ${p.name}`}
                testID={`outreach-body-${p.id}`}
              />
            </>
          ) : null}
          <View style={styles.actions}>
            {p.stage === 'new' || p.stage === 'replied' ? (
              <Button title={busy ? 'Writing' : 'Draft with AI'} size="small" variant="outline" disabled={busy} onPress={() => onDraft(p)} testID={`outreach-draft-${p.id}`} />
            ) : null}
            {p.stage === 'drafted' && p.draft.trim() ? (
              <Button title="Approve" size="small" onPress={() => move('approved')} testID={`outreach-approve-${p.id}`} />
            ) : null}
            {p.stage === 'approved' ? (
              <Button title="Open in mail app" size="small" onPress={() => { void openMail(); }} testID={`outreach-mail-${p.id}`} />
            ) : null}
            {canSend(p) ? <Button title="Copy message" size="small" variant="outline" onPress={copy} testID={`outreach-copy-${p.id}`} /> : null}
            {p.stage === 'approved' ? (
              <Button title="Mark sent" size="small" variant="outline" onPress={() => move('sent')} testID={`outreach-sent-${p.id}`} />
            ) : null}
            {p.stage === 'sent' ? (
              <Button title="Mark replied" size="small" variant="outline" onPress={() => move('replied')} testID={`outreach-replied-${p.id}`} />
            ) : null}
            <Button title="Opt out" size="small" variant="ghost" onPress={() => move('opt_out')} testID={`outreach-optout-${p.id}`} />
          </View>
        </>
      )}
    </View>
  );
};

export const OutreachScreen: React.FC = () => {
  const { colors } = useTheme();
  const projectId = (React.useContext(NavigationRouteContext)?.params as { projectId?: string } | undefined)?.projectId;
  const byProject = useOutreach((s) => s.byProject);
  const prospects = prospectsOf(byProject, projectId);
  const counts = outreachSummary(prospects);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const field = [styles.field, { borderColor: colors.border, color: colors.text }];

  const addPressed = () => {
    if (!name.trim()) { setNote('Add a name first.'); return; }
    if (email.trim() && !isEmail(email)) { setNote('That email address does not look valid.'); return; }
    const result = useOutreach.getState().add({ name, company, email, source, notes }, projectId);
    if (result.duplicate) { setNote(`${result.prospect.name} is already on the list.`); return; }
    if (result.full) { setNote('The list is full (500).'); return; }
    setName(''); setCompany(''); setEmail(''); setSource(''); setNotes('');
    setNote(`Saved ${result.prospect.name}. Nothing was sent.`);
  };

  const draftWithAi = async (p: Prospect) => {
    setBusy(p.id); setNote('');
    try {
      const ws = usePractice.getState().getWorkspace(projectId);
      const me = String(useAppStore.getState().settings?.userName || '');
      const text = await draftOutreach({
        idealClient: ws.idealClient,
        lead: p.name,
        leadNotes: [p.company, p.notes, p.source].filter(Boolean).join('; '),
        me,
        business: ws.business,
        services: '',
      });
      const current = useOutreach.getState().getProspects(projectId).find((x) => x.id === p.id);
      if (current && current.stage !== 'opt_out') {
        useOutreach.getState().put({ ...current, draft: text, stage: 'drafted', updatedAt: Date.now() }, projectId);
      }
      setNote(`Draft ready for ${p.name}. Read it, edit it if needed, then approve it.`);
    } catch (e) {
      setNote(errorText(e));
    } finally { setBusy(''); }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="outreach-screen">
      <ScreenHeader title="Sales outreach" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          This outreach workspace is built in. Your chats can find prospects, add them with a real source, and save drafts. Nothing sends by itself: you approve a draft, then send it from your own mail app. Opted-out people get no more drafts or email.
        </Text>
        <Text style={[styles.summary, { color: colors.text }]} testID="outreach-summary">
          {`${counts.new} new, ${counts.drafted} drafts, ${counts.approved} approved, ${counts.sent} sent, ${counts.replied} replied, ${counts.opt_out} opted out.`}
        </Text>

        <Text style={[styles.section, { color: colors.text }]}>Add a prospect</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={colors.textSecondary} style={field} testID="outreach-name" />
        <TextInput value={company} onChangeText={setCompany} placeholder="Company" placeholderTextColor={colors.textSecondary} style={field} testID="outreach-company" />
        <TextInput value={email} onChangeText={setEmail} placeholder="Public email (optional)" placeholderTextColor={colors.textSecondary} autoCapitalize="none" autoCorrect={false} style={field} testID="outreach-email" />
        <TextInput value={source} onChangeText={setSource} placeholder="Source link or where you found them" placeholderTextColor={colors.textSecondary} autoCapitalize="none" autoCorrect={false} style={field} testID="outreach-source" />
        <TextInput value={notes} onChangeText={setNotes} placeholder="Why they fit and what you know" placeholderTextColor={colors.textSecondary} style={field} testID="outreach-notes" />
        <View style={styles.actions}>
          <Button title="Add prospect" size="small" onPress={addPressed} testID="outreach-add" />
        </View>
        {note ? <Text style={[styles.meta, { color: colors.text }]} testID="outreach-note">{note}</Text> : null}

        <Text style={[styles.section, { color: colors.text }]}>Prospects</Text>
        {prospects.length === 0 ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            No prospects yet. Ask a chat in this Business project to find prospects, or add one above with a link to where the facts came from.
          </Text>
        ) : prospects.map((p) => (
          <ProspectCard
            key={p.id}
            prospect={p}
            busy={busy === p.id}
            onDraft={(x) => { void draftWithAi(x); }}
            onChange={(x) => useOutreach.getState().put(x, projectId)}
            onNote={setNote}
          />
        ))}
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Stages: ${PROSPECT_STAGES.map((s) => s.label).join(', ')}. One list per Business project.`}</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.sm },
  meta: { ...TYPOGRAPHY.bodySmall },
  summary: { ...TYPOGRAPHY.h3, marginTop: SPACING.xs },
  section: { ...TYPOGRAPHY.h3, marginTop: SPACING.md },
  field: { borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  card: { borderWidth: 1, padding: SPACING.md, gap: SPACING.sm },
  name: { ...TYPOGRAPHY.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  multi: { minHeight: 96, textAlignVertical: 'top' },
});
