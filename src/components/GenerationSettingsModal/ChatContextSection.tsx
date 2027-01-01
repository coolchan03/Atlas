import { setChatInstructions } from '../../chats/chatInstructions';
import React, { useEffect, useState } from 'react';
import { getMaxContextForDevice } from '../../services/llmHelpers';
import { autoReplyTokens } from '../../services/contextWindow';
import { hardwareService } from '../../services/hardware';
import { ActivityIndicator, Alert, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { useChatStore, useAppStore } from '../../stores';
import { selectIsLiteRT } from '../../stores/appStore';
import { contextCompactionService, llmService } from '../../services';
import { useChatPrefs } from '../../atlasTools/chatPrefs';
import { useAgentStore } from '../../stores/agentStore';
import { MemoryReviewCard } from '../MemoryReviewCard';
import { ChatPickers } from './ChatPickers';
import { whatToTry } from '../../utils/whatToTry';
import { FONT_SIZE, SPACING } from '../../constants';
import { SIZES } from '../../design/tokens';
import { contextUsage, editConversationSummary, supportingFileTotals, findDuplicateFiles } from '../../services/context/contextStorage';
import { searchAttachments } from '../../chatTools/conversationUtilities';

/** Chat settings: this chat's own instructions, and compressing older messages so long chats keep going. */
// eslint-disable-next-line complexity -- one settings section with several independent controls and usage fields.
export const ChatContextSection: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const convId = useChatStore((s) => s.activeConversationId);
  const conv = useChatStore((s) => s.conversations.find((c) => c.id === s.activeConversationId));
  const [text, setText] = useState(conv?.instructions || '');
  const [busy, setBusy] = useState(false);
  const [converting, setConverting] = useState('');
  const [showSummary, setShowSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(conv?.compactionSummary ?? '');
  const [editingSummary, setEditingSummary] = useState(false);
  const [fileQuery, setFileQuery] = useState('');
  const autoCompress = useChatPrefs((s) => s.autoCompress);
  const setPrefs = useChatPrefs((s) => s.set);
  const agents = useAgentStore((s) => s.agents);
  const agentName = agents.find((a) => a.id === (conv?.agentId || useAgentStore.getState().activeAgentId))?.name;
  const agentCtx = useAgentStore((s) => s.agents.find((a) => a.id === s.activeAgentId)?.contextLength);
  const isLiteRT = useAppStore(selectIsLiteRT);
  const ctxKey = isLiteRT ? 'liteRTMaxTokens' : 'contextLength';
  const ctxValue = useAppStore((s) => (s.settings as any)[ctxKey] as number) || 4096;
  const contextMode = useAppStore((s) => s.settings.contextMode ?? 'manual');
  const modelMax = useAppStore((s) => s.modelMaxContext);
  const toMarkdown = useAppStore((s) => s.settings.convertToMarkdown !== false);
  const readLong = useAppStore((s) => s.settings.readLongInParts !== false);
  const autoSteps = useAppStore((s) => s.settings.autoSteps !== false);
  const replyMode = useAppStore((s) => s.settings.maxTokensMode ?? 'auto');
  const replyTokens = useAppStore((s) => s.settings.maxTokens);
  // Same ceiling the loader uses for this phone's RAM (bigger choices would be cut down anyway).
  const ramGB = hardwareService.getTotalMemoryGB();
  const deviceCap = ramGB === 4 ? 8192 : getMaxContextForDevice(ramGB * 1024 ** 3); // 4 = "not measured yet"
  const updateSettings = useAppStore((s) => s.updateSettings);
  useEffect(() => { setText(conv?.instructions || ''); }, [convId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSummaryDraft(conv?.compactionSummary ?? ''); setEditingSummary(false); }, [convId, conv?.compactionSummary]);
  // Write to the chat a moment after typing stops (not on every key press).
  useEffect(() => {
    if (!convId || text === (conv?.instructions || '')) return;
    const t = setTimeout(() => {
      setChatInstructions(convId, text);
    }, 600);
    return () => clearTimeout(t);
  }, [text, convId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!convId || !conv) return null;

  const attachmentFiles = conv.messages.flatMap((m: any) => (m.attachments ?? []).map((a: any) => ({
    id: String(a.id ?? a.uri ?? a.fileName ?? 'file'),
    name: String(a.fileName ?? a.name ?? a.uri?.split('/').pop() ?? 'file'),
    size: Number(a.fileSize ?? a.size ?? 0),
    mimeType: String(a.mimeType ?? a.type ?? ''),
    text: typeof a.textContent === 'string' ? a.textContent : typeof a.content === 'string' ? a.content : '',
  })));
  const fileParts = attachmentFiles.filter((f) => f.text.length > 0).map((f) => ({ id: f.id, label: f.name, chars: f.text.length }));
  const conversationChars = conv.messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0);
  const summaryText = conv.compactionSummary ?? '';
  const memoryParts = summaryText ? [{ id: 'summary', label: 'Compressed summary', chars: summaryText.length }] : [];
  const usage = contextUsage({
    contextTokens: ctxValue, attachments: fileParts, memory: memoryParts,
    conversation: conversationChars ? [{ id: 'messages', label: 'Conversation', chars: conversationChars }] : [],
  });
  const fileTotals = supportingFileTotals(attachmentFiles.map((f) => ({ name: f.name, size: f.size })));
  const duplicates = findDuplicateFiles(attachmentFiles.map((f) => ({ name: f.name, size: f.size, ...(f.text ? { hash: `${f.text.length}:${f.text.slice(0, 64)}` } : {}) })));
  const visibleFiles = searchAttachments(attachmentFiles, fileQuery);

  const save = (v: string) => setText(v);
  const compress = async () => {
    if (busy) return;
    if (!llmService.isModelLoaded()) { Alert.alert('Load a model first', 'Compressing uses the loaded model to write the summary.'); return; }
    if (llmService.isCurrentlyGenerating()) { Alert.alert('Busy', 'Wait for the answer to finish, then try again.'); return; }
    setBusy(true);
    try {
      // Pressing Compress is the explicit yes that a therapy chat needs; the project's own rules still apply.
      const why = contextCompactionService.refusalReason(convId, true);
      if (why) {
        const drafting = conv?.storyMode === 'draft';
        if (!drafting) { Alert.alert('Not compressed', why); return; }
        Alert.alert('Chapters stay whole', 'Drafts are never compressed. Start the next part of this book in a new chat in the same project, with the same writer. The book so far stays in the project document.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Start next part', onPress: () => { const next = useChatStore.getState().startNextPart(convId); Alert.alert(next ? 'Next part started' : 'Could not start', next ? 'Find it in the project chats.' : 'This chat could not be found.'); } },
        ]);
        return;
      }
      const did = await contextCompactionService.compactNow(convId, 4, true);
      Alert.alert(did ? 'Chat compressed' : 'Nothing to compress', did ? 'Older messages were summarized. They stay on screen, but the AI now reads the short summary instead, so the chat can go on much longer.' : 'This chat is still short.');
    } catch (e: any) { Alert.alert('Could not compress', whatToTry(e)); } finally { setBusy(false); }
  };
  /** Turns every Word, PowerPoint, Excel, PDF, web page and CSV file in the workspace into a .md file in its Converted folder. */
  const convertWorkspace = async () => {
    if (converting) return;
    setConverting('Converting…');
    try {
      const { workspaceDir } = require('../../atlasTools/deviceTools');
      const { convertFolderToMarkdown } = require('../../services/convertFolder');
      const dir = await workspaceDir();
      const r = await convertFolderToMarkdown(dir, (done: number, total: number) => setConverting(`Converting ${done} of ${total}…`));
      const failed = r.failed.length ? `\n\n${r.failed.length} could not be read: ${r.failed.map((f: { name: string }) => f.name).join(', ')}` : '';
      Alert.alert('Markdown files', r.converted.length ? `${r.converted.length} converted, saved in ${dir}/Converted${failed}` : `Nothing to convert. Put Word, PowerPoint, Excel, PDF, web page or CSV files in ${dir} first.${failed}`);
    } catch (e: any) { Alert.alert('Could not convert', whatToTry(e)); }
    setConverting('');
  };

  return (
    <View>
      <ChatPickers conv={conv} />
      <MemoryReviewCard />
      <View style={styles.box}>
        <Text accessibilityRole="header" style={styles.title}>Memory size (context)</Text>
        <Text style={styles.hint}>
          How much of the conversation and documents the model can keep in mind. Bigger remembers more but uses more RAM and starts slower. The model reloads after a change. If a size is too much for this phone or model, Atlas goes back to the last size that worked.{agentCtx ? ` The ${agentName} agent sets its own size (${agentCtx / 1024}K): change it in Agents.` : ''}
        </Text>
        {!isLiteRT && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Automatically select a safe context window"
            accessibilityState={{ selected: contextMode === 'auto' }}
            onPress={() => updateSettings({ contextMode: 'auto' })}
            style={contextMode === 'auto' ? styles.autoOn : styles.autoOff}>
            <Text style={contextMode === 'auto' ? styles.chipTextOn : styles.chipText}>Auto (RAM-aware)</Text>
          </TouchableOpacity>
        )}
        <View style={styles.chipRow}>
          {(isLiteRT ? [2048, 4096, 8192] : [2048, 4096, 8192, 16384].filter((n) => n <= deviceCap && (!modelMax || n <= Math.max(modelMax, 4096)))).map((n) => (
            <TouchableOpacity key={n} accessibilityRole="button" accessibilityLabel={`Use ${n / 1024}K manual context`}
              accessibilityState={{ selected: (isLiteRT || contextMode === 'manual') && ctxValue === n }}
              onPress={() => updateSettings({ [ctxKey]: n, ...(!isLiteRT && { contextMode: 'manual' }) } as any)}
              style={(isLiteRT || contextMode === 'manual') && ctxValue === n ? styles.chipOn : styles.chip}>
              <Text style={(isLiteRT || contextMode === 'manual') && ctxValue === n ? styles.chipTextOn : styles.chipText}>{n / 1024}K</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text accessibilityRole="header" style={styles.subTitle}>Reply length</Text>
        <Text style={styles.hint}>
          How much the model may write in one answer. Auto follows the memory size above, so long files, code and reports are written in one go instead of stopping and needing "continue".
        </Text>
        <View style={styles.chipRow}>
          {([['auto', 'Auto'], [512, '512'], [1024, '1K'], [2048, '2K'], [4096, '4K'], [8192, '8K']] as const).map(([v, label]) => {
            const on = v === 'auto' ? replyMode !== 'manual' : replyMode === 'manual' && replyTokens === v;
            return (
              <TouchableOpacity key={String(v)} accessibilityRole="button" accessibilityLabel={v === 'auto' ? 'Automatic reply length' : `Reply length ${label} tokens`}
                accessibilityState={{ selected: on }}
                onPress={() => updateSettings(v === 'auto' ? { maxTokensMode: 'auto' } : { maxTokens: v, maxTokensMode: 'manual' })}
                style={on ? styles.chipOn : styles.chip}>
                <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {replyMode !== 'manual' && <Text style={styles.small}>Right now: up to {autoReplyTokens(ctxValue).toLocaleString()} tokens per answer.</Text>}
        <Text style={styles.small}>More options (temperature, length, GPU) are under Text generation below.</Text>
      </View>
      <View style={styles.box} testID="context-usage">
        <Text accessibilityRole="header" style={styles.title}>Memory used</Text>
        <Text style={styles.hint} testID="context-usage-total">{usage.totals.tokens.toLocaleString()} tokens ({usage.totals.percent}% of {ctxValue.toLocaleString()})</Text>
        {usage.parts.length === 0 ? <Text style={styles.small}>No conversation text, summary or supporting files yet.</Text> : usage.parts.map((part) => (
          <Text key={part.id} style={styles.small} testID={`context-part-${part.id}`}>{part.label}: {part.tokens.toLocaleString()} tokens ({part.percent}%)</Text>
        ))}
        <Text style={styles.small} testID="context-file-totals">
          {fileTotals.count} supporting file{fileTotals.count === 1 ? '' : 's'}, {fileTotals.totalBytes.toLocaleString()} bytes{fileTotals.largest ? ` · largest: ${fileTotals.largest}` : ''}
        </Text>
        {duplicates.length > 0 && (
          <Text style={[styles.small, { color: colors.error }]} testID="context-duplicates">
            Possible duplicates: {duplicates.map((d) => `${d.keep} (also ${d.duplicates.join(', ')})`).join('; ')}
          </Text>
        )}
        {attachmentFiles.length > 0 && (
          <>
            <TextInput testID="context-file-search" value={fileQuery} onChangeText={setFileQuery} placeholder="Find in supporting files"
              placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="Find in supporting files" returnKeyType="search" autoCorrect={false} />
            {!!fileQuery.trim() && (visibleFiles.length === 0
              ? <Text style={styles.small} testID="context-file-no-match">No supporting file matches.</Text>
              : visibleFiles.slice(0, 8).map((file) => (
                <Text key={file.id} style={styles.small} testID={`context-file-result-${file.id}`}>{file.name}</Text>
              )))}
          </>
        )}
      </View>
      <View style={styles.box}>
        <Text accessibilityRole="header" style={styles.title}>Instructions for this chat</Text>
        <Text style={styles.hint}>
          Added under {agentName ? `the ${agentName} agent's` : 'the agent\'s'} and the project's instructions, only in this chat. Edit agents in the Agents tab and projects in Projects.
        </Text>
        <TextInput value={text} onChangeText={save} multiline placeholder="e.g. Answer in Spanish. I am a nurse, use medical terms." placeholderTextColor={colors.textMuted}
          accessibilityLabel="Instructions for this chat" style={styles.input} />
      </View>
      <View style={styles.box}>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.title}>Convert documents to Markdown</Text>
            <Text style={styles.hint}>Web pages, Word, PowerPoint, Excel, EPUB, CSV and PDF text are turned into Markdown (headings, lists, tables) before the AI reads them. The AI follows structure better this way.</Text>
          </View>
          <Switch accessibilityLabel="Turn documents into Markdown before reading" value={toMarkdown} onValueChange={(v) => updateSettings({ convertToMarkdown: v })} testID="convert-to-markdown" />
        </View>
        <TouchableOpacity onPress={convertWorkspace} disabled={!!converting} testID="convert-workspace" accessibilityRole="button" accessibilityLabel="Convert the Atlantis workspace folder to Markdown files" accessibilityState={{ disabled: !!converting, busy: !!converting }} style={styles.convertButton}>
          <Text style={styles.link}>{converting || 'Convert the Atlantis workspace folder to Markdown files'}</Text>
        </TouchableOpacity>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.title}>Do big requests in steps</Text>
            <Text style={styles.hint}>A message that asks for several things, or is long for the model, is planned into small steps and done one at a time before the answer is written. Slower, but small models do not lose parts of it.</Text>
          </View>
          <Switch accessibilityLabel="Plan long requests into steps" value={autoSteps} onValueChange={(v) => updateSettings({ autoSteps: v })} testID="auto-steps" />
        </View>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.title}>Read very long messages in parts</Text>
            <Text style={styles.hint}>A message longer than the model's memory is read piece by piece and answered from notes, instead of its start being cut off. Slower.</Text>
          </View>
          <Switch accessibilityLabel="Read very long messages in parts" value={readLong} onValueChange={(v) => updateSettings({ readLongInParts: v })} testID="read-long-in-parts" />
        </View>
        <View style={styles.switchRowLast}>
          <View style={styles.switchText}>
            <Text style={styles.title}>Compress long chats automatically</Text>
            <Text style={styles.hint}>When a chat nears the model's memory limit, older messages are summarized so it can keep going.</Text>
          </View>
          <Switch accessibilityLabel="Compress long chats automatically" value={autoCompress} onValueChange={(v) => setPrefs({ autoCompress: v })} />
        </View>
        <View style={styles.actions}>
          <TouchableOpacity onPress={compress} disabled={busy} accessibilityRole="button" accessibilityLabel="Compress older messages now" accessibilityState={{ disabled: busy, busy }} style={styles.compressButton}>
            {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="minimize-2" size={15} color={colors.primary} />}
            <Text style={styles.compressText}>Compress now</Text>
          </TouchableOpacity>
          {!!conv.compactionSummary && (
            <>
              <TouchableOpacity testID="summary-view" accessibilityRole="button" accessibilityLabel={showSummary ? 'Hide compressed summary' : 'View compressed summary'} accessibilityState={{ expanded: showSummary }} style={styles.linkButton} onPress={() => setShowSummary((v) => !v)}><Text style={styles.secondary}>{showSummary ? 'Hide summary' : 'View summary'}</Text></TouchableOpacity>
              <TouchableOpacity testID="summary-edit" accessibilityRole="button" accessibilityLabel={editingSummary ? 'Cancel summary edit' : 'Edit compressed summary'} accessibilityState={{ expanded: editingSummary }} style={styles.linkButton} onPress={() => { setSummaryDraft(conv.compactionSummary ?? ''); setEditingSummary((v) => !v); }}><Text style={styles.secondary}>{editingSummary ? 'Cancel edit' : 'Edit summary'}</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Undo compressed summary" style={styles.linkButton} onPress={() => contextCompactionService.clearSummary(convId)}><Text style={styles.muted}>Undo</Text></TouchableOpacity>
            </>
          )}
        </View>
        {showSummary && !!conv.compactionSummary && !editingSummary && (
          <Text selectable style={styles.summary}>{conv.compactionSummary}</Text>
        )}
        {editingSummary && (
          <View>
            <TextInput testID="summary-input" value={summaryDraft} onChangeText={setSummaryDraft} multiline placeholder="Write the short summary of older messages"
              placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="Compressed chat summary" />
            <TouchableOpacity testID="summary-save" accessibilityRole="button" accessibilityLabel="Save compressed summary" onPress={() => {
              useChatStore.getState().updateCompactionState(convId, editConversationSummary(conv.compactionSummary ?? '', summaryDraft), conv.compactionCutoffMessageId);
              setEditingSummary(false); setShowSummary(true);
            }} style={styles.compressButton}>
              <Text style={styles.compressText}>Save summary</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) => {
  const chip = { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 };
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const };
  return {
    box: { backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginBottom: 12 },
    title: { color: colors.text, fontWeight: '400' as const },
    hint: { color: colors.textMuted, fontSize: FONT_SIZE.small, marginTop: 2 },
    small: { color: colors.textMuted, fontSize: FONT_SIZE.caption, marginTop: 6 },
    chipRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, marginTop: 8, gap: 8 },
    chip: { ...chip, backgroundColor: colors.background },
    chipOn: { ...chip, backgroundColor: colors.primary },
    chipText: { color: colors.text, fontSize: FONT_SIZE.compact },
    chipTextOn: { color: colors.background, fontSize: FONT_SIZE.compact },
    autoOn: { ...chip, alignSelf: 'flex-start' as const, marginTop: 8, paddingVertical: 8, backgroundColor: colors.primary },
    autoOff: { ...chip, alignSelf: 'flex-start' as const, marginTop: 8, paddingVertical: 8, backgroundColor: colors.background },
    subTitle: { color: colors.text, fontWeight: '400' as const, marginTop: 12 },
    input: { color: colors.text, backgroundColor: colors.background, borderRadius: 8, padding: 10, marginTop: 8, minHeight: 60, textAlignVertical: 'top' as const },
    switchRow: { ...row, marginBottom: 12 },
    switchRowLast: row,
    switchText: { flex: 1, paddingRight: 8 },
    convertButton: { paddingVertical: 6, marginBottom: 12, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
    link: { color: colors.primary },
    actions: { ...row, marginTop: 10, gap: 14 },
    compressButton: { ...row, borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
    linkButton: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const, paddingHorizontal: SPACING.xs },
    compressText: { color: colors.primary, marginLeft: 6 },
    secondary: { color: colors.textSecondary },
    muted: { color: colors.textMuted },
    summary: { color: colors.textSecondary, fontSize: FONT_SIZE.compact, marginTop: 8 },
  };
};
