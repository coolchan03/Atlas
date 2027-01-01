import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { PaneLayout } from './PaneLayout';
import { TWO_PANE_MIN_WIDTH } from '../layout/panePlanner';
import { useProjectStore } from '../stores/projectStore';
import { workspaceDocument, workspaceDocuments } from '../services/rag/documentWorkspace';
import type { RagDocument } from '../services/rag';
import { ErrorState } from './ErrorState';
import { useWorkspaceHostId, useWorkspacePane } from '../tablet/AdaptivePanes';
import { closeBeside, useWorkspace } from '../tablet/workspaceStore';
import { FONT_SIZE, SPACING } from '../constants';
import { SIZES } from '../design/tokens';

const PAGE = 6000;
function Reader({ projectId }: { projectId: string }) {
  const { colors } = useTheme();
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [id, setId] = useState<number>();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    workspaceDocuments(projectId).then(d => { if (active) setDocs(d); }, e => { if (active) setError(String(e.message || e)); });
    return () => { active = false; };
  }, [projectId, again]);
  useEffect(() => {
    if (id === undefined) return;
    let active = true;
    setText(''); setPage(0); setError(''); setLoading(true);
    workspaceDocument(projectId, id, 200_000).then(t => { if (active) setText(t); }, e => { if (active) setError(String(e.message || e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, id, again]);
  return <ScrollView style={styles.reader} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Project documents</Text>
    <Text style={{ color: colors.textSecondary }}>Read indexed text while keeping the chat open.</Text>
    {docs.map(d => <TouchableOpacity key={d.id} onPress={() => setId(d.id)} style={[styles.control, { borderColor: id === d.id ? colors.primary : colors.border }]} accessibilityRole="button" accessibilityLabel={`Read ${d.name}`} accessibilityState={{ selected: id === d.id }}>
      <Text style={{ color: colors.text }}>{d.name}</Text>
    </TouchableOpacity>)}
    {loading && <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}>Reading document...</Text>}
    {!!error && <ErrorState message={String(error)} retry={{ onPress: () => setAgain(n => n + 1) }} />}
    {!!text && <>
      <View style={styles.controls}>
        <TouchableOpacity disabled={page === 0} onPress={() => setPage(p => Math.max(0, p - 1))} accessibilityRole="button" accessibilityLabel="Previous page" accessibilityState={{ disabled: page === 0 }} style={styles.pageButton}><Text style={{ color: colors.primary }}>Previous</Text></TouchableOpacity>
        <Text style={{ color: colors.textSecondary }}>{page + 1} / {Math.ceil(text.length / PAGE)}</Text>
        <TouchableOpacity disabled={(page + 1) * PAGE >= text.length} onPress={() => setPage(p => p + 1)} accessibilityRole="button" accessibilityLabel="Next page" accessibilityState={{ disabled: (page + 1) * PAGE >= text.length }} style={styles.pageButton}><Text style={{ color: colors.primary }}>Next</Text></TouchableOpacity>
      </View>
      <Text selectable style={{ color: colors.text }}>{text.slice(page * PAGE, (page + 1) * PAGE)}</Text>
    </>}
  </ScrollView>;
}

/** The project documents reader, also shown in the tablet side panel next to a chat. */
export const DocumentReader = Reader;

/** Label for a button that opens or closes the document reader. */
const readerToggleLabel = (shown: boolean): string => (shown ? 'Hide document reader' : 'Show document reader');

/** Children remain mounted when the reader opens, closes or resizes. */
export function TabletDocumentPane({ projectId, children }: { projectId?: string; children: React.ReactNode }) {
  // Inside the tablet panes the side panel already shows the project's documents next to the chat; no second reader.
  const inPanes = useWorkspacePane();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const protectedProject = useProjectStore(s => !!s.projects.find(p => p.id === projectId)?.pinVerifier);
  const [open, setOpen] = useState(false);
  const [ratio, setRatio] = useState(0.34);
  useEffect(() => { setOpen(false); }, [projectId]);
  const host = useWorkspaceHostId() ?? '';
  const besideDocs = useWorkspace(s => s.besides[host]?.screen === 'ProjectDocuments');
  const canBeside = useWorkspace(s => s.hosts.includes(host));
  const hasBeside = useWorkspace(s => !!s.besides[host]);
  if (inPanes) {
    // The panes have a side panel of their own: the documents open there instead of splitting the chat pane again.
    const offer = !!projectId && !protectedProject && canBeside && !(inPanes.context.visible && !hasBeside);
    return <View style={styles.wrapper}>
      {offer && <View style={styles.controls}>
        <TouchableOpacity style={[styles.control, { borderColor: colors.border }]} testID="tablet-document-toggle-panes" accessibilityRole="button" accessibilityState={{ expanded: besideDocs }}
          onPress={() => (besideDocs ? closeBeside(host) : useWorkspace.getState().setBeside(host, { screen: 'ProjectDocuments', params: { projectId }, title: 'Project documents' }))} accessibilityLabel={readerToggleLabel(besideDocs)}>
          <Text style={{ color: colors.primary }}>{besideDocs ? 'Hide document reader' : 'Show document reader'}</Text>
        </TouchableOpacity>
      </View>}
      <View style={styles.chat}>{children}</View>
    </View>;
  }
  const available = width >= TWO_PANE_MIN_WIDTH && !!projectId && !protectedProject;
  return <View style={styles.wrapper}>
    {available && <View style={styles.controls}>
      <TouchableOpacity style={[styles.control, { borderColor: colors.border }]} onPress={() => setOpen(v => !v)} testID="tablet-document-toggle" accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={readerToggleLabel(open)}>
        <Text style={{ color: colors.primary }}>{open ? 'Hide document reader' : 'Show document reader'}</Text>
      </TouchableOpacity>
      {open && <>
        <TouchableOpacity onPress={() => setRatio(r => Math.max(0.28, r - 0.06))} accessibilityRole="button" accessibilityLabel="Make document reader narrower" accessibilityState={{ disabled: ratio <= 0.28 }} disabled={ratio <= 0.28} style={styles.pageButton}><Text style={{ color: colors.primary }}>Narrower</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setRatio(r => Math.min(0.45, r + 0.06))} accessibilityRole="button" accessibilityLabel="Make document reader wider" accessibilityState={{ disabled: ratio >= 0.45 }} disabled={ratio >= 0.45} style={styles.pageButton}><Text style={{ color: colors.primary }}>Wider</Text></TouchableOpacity>
      </>}
    </View>}
    <PaneLayout panes={available && open ? 2 : 1} trailingRatio={ratio}>
      <View style={styles.chat}>{children}</View>
      {available && open && projectId ? <View style={[styles.pane, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="tablet-document-reader">
        <Reader key={projectId} projectId={projectId} />
      </View> : null}
    </PaneLayout>
  </View>;
}
const styles = StyleSheet.create({
  wrapper: { flex: 1, minHeight: 0 },
  chat: { flex: 1, minWidth: 0 },
  pane: { minHeight: 0 },
  reader: { flex: 1 },
  content: { padding: SPACING.md, gap: SPACING.md },
  heading: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.md, paddingHorizontal: SPACING.md },
  control: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  pageButton: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
});
