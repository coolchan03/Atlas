import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useTopics } from '../topics/store';
import { missingAll } from '../topics/prepare';
import { useLongRuns } from '../longrun/store';
import { useBookRuns } from '../book/bookRun';
import { useProjectStore } from '../stores/projectStore';
import { useChatStore } from '../stores/chatStore';
import { PlanTextEditor } from './PlanTextEditor';
import { startBookFromProject } from '../writing/projectActions';
import { addItem, itemKey, limitText, moveItem, parseLimit, removeItem, replaceItem, type PlanItem } from './plan';
import { useKeptText } from '../drafts/keptText';

/** What the person has put in the plan, in the order it runs. Each item can be moved, limited, or given a start time. */
export function PlanBuilder({ items, onChange, disabled }: { items: PlanItem[]; onChange: (items: PlanItem[]) => void; disabled: boolean }) {
  const { colors } = useTheme();
  const courses = useTopics((s) => s.courses).filter((c) => missingAll(c).length > 0);
  const pausedRuns = useLongRuns((s) => s.jobs).filter((j) => j.status === 'paused');
  const books = useBookRuns((s) => s.runs).filter((b) => b.status !== 'done');
  const projects = useProjectStore((s) => s.projects);
  const conversations = useChatStore((s) => s.conversations);
  const chats = conversations.filter((c) => !c.isPrivate && !c.isArchived).slice(0, 12);
  const [promptName, setPromptName] = useState('');
  const [promptTask, setPromptTask] = useKeptText('overnight-task');
  const [chatId, setChatId] = useState('');
  const [chatInstruction, setChatInstruction] = useState('');
  const [socialName, setSocialName] = useState('');
  const [socialBrief, setSocialBrief] = useKeptText('overnight-social');
  const [socialPlatforms, setSocialPlatforms] = useState('');
  const [socialWeeks, setSocialWeeks] = useState('4');
  const [socialProjectId, setSocialProjectId] = useState('');
  const [language, setLanguage] = useState('');
  const [appName, setAppName] = useState('');
  const [appBrief, setAppBrief] = useKeptText('overnight-app');
  const [codeTask, setCodeTask] = useKeptText('overnight-code');
  const [asText, setAsText] = useState(false);
  const [bookNote, setBookNote] = useState('');
  const [startingBook, setStartingBook] = useState(false);
  const has = (item: PlanItem) => items.some((x) => itemKey(x) === itemKey(item));
  const add = (item: PlanItem) => onChange(addItem(items, item));
  const addLanguage = () => {
    if (language.trim()) add({ kind: 'vacation', language: language.trim() });
    setLanguage('');
  };
  const addMiniApp = () => {
    if (appName.trim() && appBrief.trim()) add({ kind: 'miniapp', name: appName.trim(), brief: appBrief.trim() });
    setAppName('');
    setAppBrief('');
  };
  const addCode = () => {
    if (codeTask.trim()) add({ kind: 'code', task: codeTask.trim() });
    setCodeTask('');
  };
  const addPrompt = () => {
    if (!promptTask.trim()) return;
    add({ kind: 'prompt', name: promptName.trim() || 'AI task', instructions: promptTask.trim() });
    setPromptName(''); setPromptTask('');
  };
  const addChat = () => {
    if (!chatId || !chatInstruction.trim()) return;
    add({ kind: 'chat', conversationId: chatId, instruction: chatInstruction.trim() });
    setChatId(''); setChatInstruction('');
  };
  const addSocial = () => {
    if (!socialName.trim() || !socialBrief.trim()) return;
    const weeks = Math.max(1, Math.min(12, Number(socialWeeks.replace(/\D/g, '')) || 4));
    add({
      kind: 'social', name: socialName.trim(), brief: socialBrief.trim(),
      ...(socialPlatforms.trim() ? { platforms: socialPlatforms.trim() } : {}),
      ...(weeks !== 4 ? { weeks } : {}),
      ...(socialProjectId ? { project: socialProjectId } : {}),
    });
    setSocialName(''); setSocialBrief(''); setSocialPlatforms(''); setSocialWeeks('4');
  };
  const edit = (index: number, next: PlanItem) => onChange(replaceItem(items, index, next));
  // Tapping a project that is already in the plan, or holding it, starts a book from its chats and files and adds that book to the plan.
  const bookFrom = (projectId: string) => {
    if (startingBook) return;
    setStartingBook(true);
    setBookNote('Starting the book...');
    startBookFromProject(projectId)
      .then((r) => {
        setBookNote(r.message.replace(/ Add it to the overnight plan to have it written overnight\./, ' It is in the plan below; start the plan to write it.'));
        if (r.runId) onChange(addItem(items, { kind: 'book', runId: r.runId }));
      })
      .catch((e: unknown) => setBookNote(e instanceof Error ? e.message : 'The book could not be started.'))
      .finally(() => setStartingBook(false));
  };
  if (asText) return (
    <View style={styles.stack}>
      <Button title="Back to the steps" variant="outline" onPress={() => setAsText(false)} testID="plan-text-close" />
      <PlanTextEditor items={items} onChange={onChange} disabled={disabled} />
    </View>
  );
  const planButton = ({ title, item, testID, onAgain }: { title: string; item: PlanItem; testID: string; onAgain?: () => void }) => (
    <Button key={testID} title={has(item) ? `Added: ${title}` : `Add: ${title}`} variant={has(item) ? 'primary' : 'outline'} disabled={disabled}
      onPress={() => (has(item) && onAgain ? onAgain() : add(item))} onLongPress={onAgain} testID={testID} />
  );
  const addButton = (title: string, item: PlanItem, testID: string) => planButton({ title, item, testID });
  return (
    <View style={styles.stack}>
      <Text style={[styles.text, { color: colors.text }]}>Order of the plan. Steps run from the top down.</Text>
      {items.length === 0 && <Text style={[styles.meta, { color: colors.textMuted }]} testID="plan-empty">Nothing in the plan yet. Add a step below.</Text>}
      {items.map((item, i) => (
        <View key={itemKey(item)} style={styles.item} testID={`plan-item-${i}`}>
          <Text style={[styles.text, { color: colors.text }]}>{i + 1}. {describeItem(item)}</Text>
          {item.kind === 'briefing' && <>
            <TextInput value={item.notBefore ?? ''} onChangeText={(t) => edit(i, { ...item, notBefore: t })} editable={!disabled} placeholder="Start not before HH:MM, e.g. 05:00" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" testID={`plan-notbefore-${i}`} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <Text style={[styles.meta, { color: colors.textMuted }]}>The news runs only at this time. If the plan reaches it later, it waits for the next one.</Text>
          </>}
          {item.kind === 'course' && <TextInput value={limitText(item.limit?.count)} onChangeText={(t) => edit(i, { ...item, limit: { ...item.limit, count: parseLimit(t) } })} editable={!disabled} placeholder="Levels this run (blank = all)" placeholderTextColor={colors.textMuted} keyboardType="number-pad" testID={`plan-count-${i}`} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />}
          {(item.kind === 'longrun' || item.kind === 'summaries' || item.kind === 'book') && <TextInput value={limitText(item.limit?.minutes)} onChangeText={(t) => edit(i, { ...item, limit: { ...item.limit, minutes: parseLimit(t) } })} editable={!disabled} placeholder="Minutes this run (blank = no limit)" placeholderTextColor={colors.textMuted} keyboardType="number-pad" testID={`plan-minutes-${i}`} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />}
          {!disabled && <View style={styles.row}>
            <Button title="Up" variant="outline" disabled={i === 0} onPress={() => onChange(moveItem(items, i, -1))} testID={`plan-up-${i}`} />
            <Button title="Down" variant="outline" disabled={i === items.length - 1} onPress={() => onChange(moveItem(items, i, 1))} testID={`plan-down-${i}`} />
            <Button title="Remove" variant="outline" onPress={() => onChange(removeItem(items, i))} testID={`plan-remove-${i}`} />
          </View>}
        </View>
      ))}
      {!disabled && <>
        <Button title="Edit as text" variant="outline" onPress={() => setAsText(true)} testID="plan-text-open" />
        <Text style={[styles.meta, { color: colors.textMuted }]}>Add a step:</Text>
        {addButton("Today's briefing (news)", { kind: 'briefing' }, 'overnight-add-briefing')}
        {courses.map((c) => addButton(`levels of ${c.title} (${missingAll(c).length})`, { kind: 'course', courseId: c.id }, `overnight-add-course-${c.id}`))}
        {pausedRuns.map((j) => addButton(`Long run, ${j.instruction.slice(0, 40)}`, { kind: 'longrun', jobId: j.id }, `overnight-add-longrun-${j.id}`))}
        {books.map((b) => addButton(`write the book ${b.title}`, { kind: 'book', runId: b.id }, `overnight-add-book-${b.id}`))}
        {addButton('suggest chats to compact', { kind: 'compact' }, 'overnight-add-compact')}
        {projects.length > 0 && <Text style={[styles.meta, { color: colors.textMuted }]}>Tap a project again, or hold it, to write a book from its chats and files.</Text>}
        {projects.map((p) => planButton({ title: `summaries of ${p.name}`, item: { kind: 'summaries', projectId: p.id }, testID: `overnight-add-summaries-${p.id}`, onAgain: () => bookFrom(p.id) }))}
        {!!bookNote && <Text style={[styles.meta, { color: colors.textMuted }]} testID="overnight-book-note">{bookNote}</Text>}
        <TextInput value={language} onChangeText={setLanguage} placeholder="Language to learn, e.g. Spanish" placeholderTextColor={colors.textMuted} testID="overnight-language-input" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Add: trip words for this language" variant="outline" onPress={addLanguage} disabled={!language.trim()} testID="overnight-language-add" />
        <TextInput value={appName} onChangeText={setAppName} placeholder="Mini-app name, e.g. Tip calculator" placeholderTextColor={colors.textMuted} testID="overnight-miniapp-name" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={appBrief} onChangeText={setAppBrief} multiline placeholder="What it should do" placeholderTextColor={colors.textMuted} testID="overnight-miniapp-brief" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Add: build this mini-app" variant="outline" onPress={addMiniApp} disabled={!appName.trim() || !appBrief.trim()} testID="overnight-miniapp-add" />
        <TextInput value={codeTask} onChangeText={setCodeTask} multiline placeholder="Coding task, e.g. add tests for the parser and fix what fails" placeholderTextColor={colors.textMuted} testID="overnight-code-task" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Add: do this coding task" variant="outline" onPress={addCode} disabled={!codeTask.trim()} testID="overnight-code-add" />
        <Text style={[styles.meta, { color: colors.textMuted, marginTop: SPACING.sm }]}>Any other AI task</Text>
        <TextInput value={promptName} onChangeText={setPromptName} placeholder="Short name, e.g. Draft weekly newsletter" placeholderTextColor={colors.textMuted} testID="overnight-prompt-name" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={promptTask} onChangeText={setPromptTask} multiline placeholder="What should the AI do? Add all details and limits." placeholderTextColor={colors.textMuted} testID="overnight-prompt-instructions" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Add: this AI task" variant="outline" onPress={addPrompt} disabled={!promptTask.trim()} testID="overnight-prompt-add" />
        <Text style={[styles.meta, { color: colors.textMuted, marginTop: SPACING.sm }]}>Continue an existing chat</Text>
        {chats.length === 0 && <Text style={[styles.meta, { color: colors.textMuted }]} testID="overnight-chat-none">No chats yet. Start a chat first, then pick it here.</Text>}
        <View style={styles.row}>
          {chats.map((c) => (
            <Button key={c.id} title={c.title} size="small" variant={chatId === c.id ? 'primary' : 'outline'} onPress={() => setChatId(c.id)} testID={`overnight-chat-pick-${c.id}`} />
          ))}
        </View>
        <TextInput value={chatInstruction} onChangeText={setChatInstruction} multiline placeholder="Follow-up instruction, e.g. Continue with the next section" placeholderTextColor={colors.textMuted} testID="overnight-chat-instruction" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Add: continue this chat" variant="outline" onPress={addChat} disabled={!chatId || !chatInstruction.trim()} testID="overnight-chat-add" />
        <Text style={[styles.meta, { color: colors.textMuted, marginTop: SPACING.sm }]}>Social media schedule</Text>
        <TextInput value={socialName} onChangeText={setSocialName} placeholder="Schedule name, e.g. April Instagram plan" placeholderTextColor={colors.textMuted} testID="overnight-social-name" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={socialBrief} onChangeText={setSocialBrief} multiline placeholder="Business, audience and goal, e.g. promote my bakery's spring menu" placeholderTextColor={colors.textMuted} testID="overnight-social-brief" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={socialPlatforms} onChangeText={setSocialPlatforms} placeholder="Platforms (optional), e.g. Instagram, Facebook, LinkedIn" placeholderTextColor={colors.textMuted} testID="overnight-social-platforms" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={socialWeeks} onChangeText={(t) => setSocialWeeks(t.replace(/\D/g, '').slice(0, 2))} placeholder="Weeks (1 to 12)" placeholderTextColor={colors.textMuted} keyboardType="number-pad" testID="overnight-social-weeks" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        {projects.length > 0 && <>
          <Text style={[styles.meta, { color: colors.textMuted }]}>Save schedule to (optional):</Text>
          <View style={styles.row}>
            <Button title="Chat" size="small" variant={!socialProjectId ? 'primary' : 'outline'} onPress={() => setSocialProjectId('')} testID="overnight-social-project-none" />
            {projects.slice(0, 8).map((p) => (
              <Button key={p.id} title={p.name} size="small" variant={socialProjectId === p.id ? 'primary' : 'outline'} onPress={() => setSocialProjectId(p.id)} testID={`overnight-social-project-${p.id}`} />
            ))}
          </View>
        </>}
        <Button title="Add: social media schedule" variant="outline" onPress={addSocial} disabled={!socialName.trim() || !socialBrief.trim()} testID="overnight-social-add" />
      </>}
    </View>
  );
}

/** The line that names a step in the plan. */
// eslint-disable-next-line complexity -- one short description for each plan step kind.
function describeItem(item: PlanItem): string {
  switch (item.kind) {
    case 'briefing': return `Today's briefing${item.notBefore ? ', not before '.concat(String(item.notBefore)) : ''}`;
    case 'course': return `Levels of ${useTopics.getState().courses.find((c) => c.id === item.courseId)?.title ?? 'a course'}${item.limit?.count ? ', '.concat(String(item.limit.count), ' this run') : ''}`;
    case 'longrun': return `Long run${item.limit?.minutes ? ', up to '.concat(String(item.limit.minutes), ' min') : ''}`;
    case 'summaries': return `Summaries of ${useProjectStore.getState().projects.find((p) => p.id === item.projectId)?.name ?? 'a project'}${item.limit?.minutes ? ', up to '.concat(String(item.limit.minutes), ' min') : ''}`;
    case 'book': return `Book: ${useBookRuns.getState().runs.find((r) => r.id === item.runId)?.title ?? 'a book'}${item.limit?.minutes ? ', up to '.concat(String(item.limit.minutes), ' min') : ''}`;
    case 'vacation': return `Trip words: ${item.language}`;
    case 'miniapp': return `Mini-app: ${item.name}`;
    case 'code': return `Coding: ${item.task.slice(0, 60)}`;
    case 'prompt': return `AI task: ${item.name}`;
    case 'chat': return `Continue chat: ${useChatStore.getState().conversations.find((c) => c.id === item.conversationId)?.title ?? 'a chat'}`;
    case 'social': {
      const projectName = item.project ? useProjectStore.getState().projects.find((p) => p.id === item.project)?.name ?? 'project' : '';
      const projectSuffix = projectName ? ` (project: ${projectName})` : '';
      return `Social media schedule: ${item.name}${projectSuffix}`;
    }
    case 'compact': return 'Suggest chats to compact';
  }
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.xs },
  item: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.metaSmall },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
});
