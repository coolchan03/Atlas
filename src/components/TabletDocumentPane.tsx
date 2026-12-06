import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { useProjectStore } from '../stores/projectStore';
import { workspaceDocument, workspaceDocuments } from '../services/rag/documentWorkspace';
import type { RagDocument } from '../services/rag';

const PAGE = 6000;
export function tabletPaneWidth(width: number, ratio: number): number {
  return Math.round(Math.max(280, Math.min(width - 560, width * ratio)));
}
function Reader({ projectId }: { projectId: string }) {
  const { colors } = useTheme();
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [id, setId] = useState<number>();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    workspaceDocuments(projectId).then(d => { if (active) setDocs(d); }, e => { if (active) setError(String(e.message || e)); });
    return () => { active = false; };
  }, [projectId]);
  useEffect(() => {
    if (id === undefined) return;
    let active = true;
    setText(''); setPage(0); setError(''); setLoading(true);
    workspaceDocument(projectId, id, 200_000).then(t => { if (active) setText(t); }, e => { if (active) setError(String(e.message || e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, id]);
  return <ScrollView style={styles.reader} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={[styles.heading, { color: colors.text }]}>Project documents</Text>
    <Text style={{ color: colors.textSecondary }}>Read indexed text while keeping the chat open.</Text>
    {docs.map(d => <TouchableOpacity key={d.id} onPress={() => setId(d.id)} style={[styles.control, { borderColor: id === d.id ? colors.primary : colors.border }]} accessibilityRole="button">
      <Text style={{ color: colors.text }}>{d.name}</Text>
    </TouchableOpacity>)}
    {loading && <Text style={{ color: colors.textMuted }}>Reading document...</Text>}
    {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
    {!!text && <>
      <View style={styles.controls}>
        <TouchableOpacity disabled={page === 0} onPress={() => setPage(p => Math.max(0, p - 1))}><Text style={{ color: colors.primary }}>Previous</Text></TouchableOpacity>
        <Text style={{ color: colors.textSecondary }}>{page + 1} / {Math.ceil(text.length / PAGE)}</Text>
        <TouchableOpacity disabled={(page + 1) * PAGE >= text.length} onPress={() => setPage(p => p + 1)}><Text style={{ color: colors.primary }}>Next</Text></TouchableOpacity>
      </View>
      <Text selectable style={{ color: colors.text }}>{text.slice(page * PAGE, (page + 1) * PAGE)}</Text>
    </>}
  </ScrollView>;
}

/** Children remain mounted when the reader opens, closes or resizes. */
export function TabletDocumentPane({ projectId, children }: { projectId?: string; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const protectedProject = useProjectStore(s => !!s.projects.find(p => p.id === projectId)?.pinVerifier);
  const [open, setOpen] = useState(false);
  const [ratio, setRatio] = useState(0.34);
  useEffect(() => { setOpen(false); }, [projectId]);
  const available = width >= 960 && !!projectId && !protectedProject;
  return <View style={styles.wrapper}>
    {available && <View style={styles.controls}>
      <TouchableOpacity style={[styles.control, { borderColor: colors.border }]} onPress={() => setOpen(v => !v)} testID="tablet-document-toggle" accessibilityRole="button">
        <Text style={{ color: colors.primary }}>{open ? 'Hide document reader' : 'Show document reader'}</Text>
      </TouchableOpacity>
      {open && <>
        <TouchableOpacity onPress={() => setRatio(r => Math.max(0.28, r - 0.06))} accessibilityLabel="Make document reader narrower"><Text style={{ color: colors.primary }}>Narrower</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setRatio(r => Math.min(0.45, r + 0.06))} accessibilityLabel="Make document reader wider"><Text style={{ color: colors.primary }}>Wider</Text></TouchableOpacity>
      </>}
    </View>}
    <View style={styles.split}>
      <View style={styles.chat}>{children}</View>
      {available && open && projectId && <View style={[styles.pane, { width: tabletPaneWidth(width, ratio), borderColor: colors.border, backgroundColor: colors.surface }]} testID="tablet-document-reader">
        <Reader key={projectId} projectId={projectId} />
      </View>}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrapper: { flex: 1, minHeight: 0 },
  split: { flex: 1, flexDirection: 'row', minHeight: 0 },
  chat: { flex: 1, minWidth: 0 },
  pane: { borderLeftWidth: 1, minHeight: 0 },
  reader: { flex: 1 },
  content: { padding: 12, gap: 12 },
  heading: { fontSize: 16, fontWeight: '400' },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingHorizontal: 12 },
  control: { borderWidth: 1, borderRadius: 8, padding: 8 },
});
