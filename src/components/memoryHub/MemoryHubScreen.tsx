import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { Button } from '../Button';
import {
  MEMORY_SCOPES, MEMORY_LIMITS, createMemoryEntry, createMemoryStorage, exportMemoriesJson, memoryExpired,
  searchMemories, updateMemoryEntry, type MemoryEntry, type MemoryScope, type MemoryStorage, type SemanticRanker,
} from '../../memoryHub';

type Colors = ReturnType<typeof useTheme>['colors'];
type FilterScope = MemoryScope | 'all';

interface Draft {
  id: string | null;
  scope: MemoryScope;
  scopeId: string;
  text: string;
  tags: string;
  source: string;
  confidence: string;
}

const EMPTY_DRAFT: Draft = { id: null, scope: 'user', scopeId: '', text: '', tags: '', source: 'user', confidence: '' };
const FILTERS: FilterScope[] = ['all', 'user', 'project', 'agent', 'team'];

function MemoryRow({ entry, colors, now, disabled, onEdit, onDelete }: { entry: MemoryEntry; colors: Colors; now?: number; disabled?: boolean; onEdit: (entry: MemoryEntry) => void; onDelete: (id: string) => void }) {
  const expired = memoryExpired(entry, now);
  const meta = [entry.scope === 'user' ? 'User' : `${entry.scope[0].toUpperCase()}${entry.scope.slice(1)}: ${entry.scopeId ?? ''}`, entry.source, ...entry.tags.map((tag) => `#${tag}`)].filter(Boolean).join(' · ');
  return (
    <View testID={`memory-item-${entry.id}`} style={[styles.item, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={[styles.itemText, { color: colors.text }]}>{entry.text}</Text>
      <Text style={[styles.meta, { color: expired ? colors.error : colors.textMuted }]}>{expired ? 'Expired · ' : ''}{meta}</Text>
      <View style={styles.rowActions}>
        <Button title="Edit" size="small" variant="outline" disabled={disabled} onPress={() => onEdit(entry)} testID={`memory-edit-${entry.id}`} />
        <Button title="Delete" size="small" variant="ghost" disabled={disabled} onPress={() => onDelete(entry.id)} testID={`memory-delete-${entry.id}`} />
      </View>
    </View>
  );
}

function MemoryForm({ draft, colors, onChange, onSave, onCancel }: { draft: Draft; colors: Colors; onChange: (next: Draft) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <View style={[styles.form, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="memory-form">
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{draft.id ? 'Edit memory' : 'Add memory'}</Text>
      <View style={styles.scopeRow}>
        {MEMORY_SCOPES.map((scope) => (
          <Button key={scope} title={scope[0].toUpperCase() + scope.slice(1)} size="small" variant={draft.scope === scope ? 'primary' : 'outline'}
            onPress={() => onChange({ ...draft, scope })} testID={`memory-scope-${scope}`} />
        ))}
      </View>
      {draft.scope !== 'user' && (
        <>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Scope ID</Text>
          <TextInput testID="memory-scope-id-input" value={draft.scopeId} onChangeText={(scopeId) => onChange({ ...draft, scopeId })}
            placeholder={`${draft.scope} id`} placeholderTextColor={colors.textMuted} accessibilityLabel={`${draft.scope} id`}
            style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        </>
      )}
      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Memory text</Text>
      <TextInput testID="memory-text-input" value={draft.text} onChangeText={(text) => onChange({ ...draft, text })} multiline
        placeholder="What should Atlantis remember?" placeholderTextColor={colors.textMuted} accessibilityLabel="Memory text"
        style={[styles.input, styles.textArea, { color: colors.text, borderColor: colors.border }]} />
      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Tags</Text>
      <TextInput testID="memory-tags-input" value={draft.tags} onChangeText={(tags) => onChange({ ...draft, tags })}
        placeholder="Tags, separated by commas" placeholderTextColor={colors.textMuted} accessibilityLabel="Memory tags"
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      <View style={styles.twoCols}>
        <View style={styles.flex}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Source</Text>
          <TextInput testID="memory-source-input" value={draft.source} onChangeText={(source) => onChange({ ...draft, source })}
            placeholder="Source (chat, user, import)" placeholderTextColor={colors.textMuted} accessibilityLabel="Memory source"
            style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        </View>
        <View style={styles.confidence}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Confidence</Text>
          <TextInput testID="memory-confidence-input" value={draft.confidence} onChangeText={(confidence) => onChange({ ...draft, confidence })}
            placeholder="0 to 1" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" accessibilityLabel="Memory confidence"
            style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        </View>
      </View>
      <View style={styles.rowActions}>
        <Button title="Save memory" size="small" onPress={onSave} testID="memory-save" />
        <Button title="Cancel" size="small" variant="ghost" onPress={onCancel} testID="memory-cancel" />
      </View>
    </View>
  );
}

export interface MemoryHubScreenProps {
  initialEntries?: MemoryEntry[];
  storage?: MemoryStorage;
  semanticRanker?: SemanticRanker;
  now?: number;
  onExport?: (json: string) => void;
}

/** Editable Memory hub: scope filters, search, add/edit/delete, local persistence and redacted JSON export. */
export function MemoryHubScreen({ initialEntries, storage, semanticRanker, now, onExport }: MemoryHubScreenProps) {
  const { colors } = useTheme();
  const store = useMemo(() => storage ?? createMemoryStorage(), [storage]);
  const [entries, setEntries] = useState<MemoryEntry[]>(initialEntries ?? []);
  const [visible, setVisible] = useState<MemoryEntry[]>(initialEntries ?? []);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterScope>('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(initialEntries === undefined);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialEntries !== undefined) return undefined;
    let alive = true;
    store.load().then((loaded) => { if (alive) { setEntries(loaded); setLoading(false); } }).catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [initialEntries, store]);

  useEffect(() => {
    let alive = true;
    searchMemories(entries, { query, scope: filter, semanticRanker, now }).then((found) => { if (alive) setVisible(found); }).catch(() => { if (alive) setVisible([]); });
    return () => { alive = false; };
  }, [entries, filter, query, semanticRanker, now]);

  const persist = useCallback(async (next: MemoryEntry[]): Promise<boolean> => {
    setSaving(true);
    try { await store.save(next); setEntries(next); return true; }
    catch (error) { setStatus(`Could not save: ${error instanceof Error ? error.message : String(error)}`); return false; }
    finally { setSaving(false); }
  }, [store]);

  const openAdd = () => {
    setStatus('');
    setDraft({ ...EMPTY_DRAFT, scope: filter === 'all' ? 'user' : filter });
  };
  const openEdit = (entry: MemoryEntry) => {
    setStatus('');
    setDraft({ id: entry.id, scope: entry.scope, scopeId: entry.scopeId ?? '', text: entry.text, tags: entry.tags.join(', '), source: entry.source, confidence: entry.confidence === null ? '' : String(entry.confidence) });
  };
  const saveDraft = async () => {
    if (!draft) return;
    try {
      const tags = draft.tags.split(',').map((tag) => tag.trim()).filter(Boolean);
      const confidence = draft.confidence.trim() ? Number(draft.confidence) : null;
      const scopeId = draft.scope === 'user' ? null : draft.scopeId;
      if (draft.id) {
        const existing = entries.find((entry) => entry.id === draft.id);
        if (!existing) throw new Error('That memory no longer exists.');
        const next = updateMemoryEntry(existing, { scope: draft.scope, scopeId, text: draft.text, tags, source: draft.source, confidence }, now);
        if (!(await persist(entries.map((entry) => entry.id === next.id ? next : entry)))) return;
        setStatus('Memory updated.');
      } else {
        if (entries.length >= MEMORY_LIMITS.maxEntries) throw new Error(`The memory hub already holds ${MEMORY_LIMITS.maxEntries} entries.`);
        const added = createMemoryEntry({ scope: draft.scope, scopeId, text: draft.text, tags, source: draft.source, confidence, now });
        if (!(await persist([added, ...entries]))) return;
        setStatus('Memory saved.');
      }
      setDraft(null);
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
  };
  const deleteEntry = async (id: string) => {
    try { if (await persist(entries.filter((entry) => entry.id !== id))) setStatus('Memory deleted.'); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
  };
  const exportJson = () => {
    const json = exportMemoriesJson(entries, now);
    if (onExport) onExport(json);
    else Clipboard.setString(json);
    setStatus(`Exported ${entries.length} ${entries.length === 1 ? 'memory' : 'memories'} (secrets redacted).`);
  };

  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Memory hub</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Saved facts for you, projects, agents and teams. Only text is shown here; secrets are removed on export.</Text>
      <View style={styles.toolbar}>
        <Button title="Add memory" size="small" onPress={openAdd} testID="memory-add" />
        <Button title="Export JSON" size="small" variant="outline" onPress={exportJson} testID="memory-export" />
      </View>
      <TextInput testID="memory-search" value={query} onChangeText={setQuery} placeholder="Search memories" placeholderTextColor={colors.textMuted}
        accessibilityLabel="Search memories" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
      <View style={styles.scopeRow}>
        {FILTERS.map((name) => (
          <Button key={name} title={name === 'all' ? 'All' : name[0].toUpperCase() + name.slice(1)} size="small" variant={filter === name ? 'primary' : 'outline'}
            onPress={() => setFilter(name)} testID={`memory-filter-${name}`} />
        ))}
      </View>
      {draft ? <MemoryForm draft={draft} colors={colors} onChange={setDraft} onSave={() => { void saveDraft(); }} onCancel={() => setDraft(null)} /> : null}
      {!!status && <Text testID="memory-status" accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>{status}</Text>}
      {loading && <Text style={[styles.note, { color: colors.textSecondary }]}>Loading memories…</Text>}
      {!loading && visible.length === 0 && (
        <View style={styles.emptyBox} testID="memory-empty">
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            {query.trim() || filter !== 'all' ? 'No memories match this search and filter.' : 'No memories here yet. Add one to keep a fact for chats.'}
          </Text>
          {query.trim() || filter !== 'all'
            ? <Button title="Clear search and filters" size="small" variant="outline" onPress={() => { setQuery(''); setFilter('all'); }} testID="memory-empty-clear" />
            : <Button title="Add a memory" size="small" onPress={openAdd} testID="memory-empty-add" />}
        </View>
      )}
      {visible.map((entry) => (
        <MemoryRow key={entry.id} entry={entry} colors={colors} now={now} disabled={saving} onEdit={openEdit} onDelete={(id) => { void deleteEntry(id); }} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { width: '100%' as const, maxWidth: 1100, alignSelf: 'center' as const, padding: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.xxl },
  emptyBox: { gap: SPACING.sm, alignItems: 'flex-start' as const },
  title: { ...TYPOGRAPHY.h2 },
  heading: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  scopeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: SIZES.touchTarget, ...TYPOGRAPHY.body },
  textArea: { minHeight: 88, textAlignVertical: 'top' },
  form: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  twoCols: { flexDirection: 'row', gap: SPACING.xs },
  flex: { flex: 1 },
  confidence: { width: 120 },
  fieldLabel: { ...TYPOGRAPHY.meta },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  item: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  itemText: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.bodySmall },
});
