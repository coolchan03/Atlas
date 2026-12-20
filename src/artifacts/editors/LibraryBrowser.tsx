/**
 * The file library list, shared by the Artifacts screen and the library widget: search titles and contents, filter by kind
 * and folder, sort, and act on a file (open, rename, move to a folder, duplicate, export a copy, delete). New files and
 * files from the device open straight in the editor that fits them. Files with unsaved edits are marked, and new files not
 * yet saved are listed so they are never lost from view. The same list shows images made in chat and books written, when
 * the caller can open them.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import { useArtifacts } from '../store';
import { exportArtifact } from '../export';
import { KIND_FILTERS, LIBRARY_SORTS, foldersOf, searchLibrary, type EditorKind, type KindFilter, type LibrarySort } from '../library';
import { editorTitle, findEditorInstance, openNewFile, unsavedArtifactIds, unsavedNewFiles } from '../editorSession';
import { useWidgetInstances } from '../../widgets/host/instances';
import { confirmDiscard } from '../../shell/unsavedChanges';
import { IMPORTABLE_HINT, readImportable } from '../importFile';
import { MenuSheet, type MenuItem } from './MenuSheet';
import { PromptSheet } from './PromptSheet';
import type { Artifact } from '../model';
import { filesInProject, visibleInAllFiles } from '../projectFiles';
import { ProjectDocuments, ProjectPicker } from './ProjectFilesSection';
import { useProjectStore } from '../../stores/projectStore';
import { useAppStore, galleryImages } from '../../stores/appStore';
import { useChatStore } from '../../stores/chatStore';
import { useBookRuns, type BookRun } from '../../book/bookRun';
import type { GeneratedImage } from '../../types';
import { buildCreationRows, visibleBooks, visibleImages } from '../creations';
import { CreationItem } from './CreationItem';
import { go as goTo } from '../../shell/destinations';

function Chip({ label, active, onPress, testID }: { label: string; active: boolean; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={label} onPress={onPress}
      style={[styles.chip, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.surfaceHover : undefined }]}>
      <Text style={[styles.chipText, { color: active ? colors.primary : colors.textSecondary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const fileKindOf = (kind: KindFilter): KindFilter => (kind === 'image' || kind === 'book' ? 'all' : kind);

interface EmptyCounts { files: number; images: number; books: number; projectId?: string }

function emptyCopy(kind: KindFilter, { files, images, books, projectId }: EmptyCounts): { emptyTitle: string; emptyText: string } {
  if (kind === 'image') return { emptyTitle: images ? 'No images match' : 'No images yet', emptyText: images ? 'Try other words, or clear the filters.' : 'Images you make in a chat show here.' };
  if (kind === 'book') return { emptyTitle: books ? 'No books match' : 'No books yet', emptyText: books ? 'Try other words, or clear the filters.' : 'Books you write in a project show here. Start one from a chat or a writing project.' };
  const any = files + images + books > 0;
  if (kind === 'all' && any) return { emptyTitle: 'Nothing matches', emptyText: 'Try other words, or clear the filters.' };
  if (files) return { emptyTitle: 'No files match', emptyText: 'Try other words, or clear the filters.' };
  if (projectId) return { emptyTitle: 'No files yet', emptyText: 'Files you save from this project\'s chats show here.' };
  return { emptyTitle: 'No files yet', emptyText: `Make a document, spreadsheet or code file with +, make an image in a chat, write a book, save a reply from a chat, or open a file from this device. ${IMPORTABLE_HINT}` };
}

interface Props {
  /** Show a file: the screen puts it in a pane or full screen, the widget opens it larger. */
  onOpen: (instanceId: string) => void;
  /** Open a library file (the caller decides where); returns nothing. */
  onOpenArtifact: (artifactId: string) => void;
  /** Open an image made in chat. When omitted, images are not listed. */
  onOpenImage?: (image: GeneratedImage) => void;
  /** Open a book written for a project. When omitted, books are not listed. */
  onOpenBook?: (book: BookRun) => void;
  selectedId?: string;
  compact?: boolean;
  /** Show only this project's files (and its documents). Undefined shows all files outside protected projects. */
  projectId?: string;
  onProjectChange?: (projectId?: string) => void;
}

export function LibraryBrowser({ onOpen, onOpenArtifact, onOpenImage, onOpenBook, selectedId, compact, projectId, onProjectChange }: Props) {
  const { colors } = useTheme();
  const allArtifacts = useArtifacts((s) => s.artifacts);
  const projects = useProjectStore((s) => s.projects);
  const generatedImages = useAppStore((s) => s.generatedImages);
  const hiddenImages = useAppStore((s) => s.hiddenImages);
  const conversations = useChatStore((s) => s.conversations);
  const bookRuns = useBookRuns((s) => s.runs);
  const artifacts = useMemo(() => (projectId ? filesInProject(allArtifacts, projectId) : visibleInAllFiles(allArtifacts)), [allArtifacts, projectId, projects]); // eslint-disable-line react-hooks/exhaustive-deps
  const images = useMemo(() => (onOpenImage ? visibleImages({ images: galleryImages(generatedImages, hiddenImages), chats: conversations, projects, projectId }) : []), [onOpenImage, generatedImages, hiddenImages, conversations, projects, projectId]);
  const books = useMemo(() => (onOpenBook ? visibleBooks(bookRuns, projects, projectId) : []), [onOpenBook, bookRuns, projects, projectId]);
  const instances = useWidgetInstances((s) => s.instances);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [folder, setFolder] = useState<string | undefined>(undefined);
  const [sort, setSort] = useState<LibrarySort>('recent');
  const [menuFor, setMenuFor] = useState<Artifact | null>(null);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<Artifact | null>(null);
  const [moving, setMoving] = useState<Artifact | null>(null);
  useEffect(() => { setFolder(undefined); }, [projectId]);
  const fileKind = fileKindOf(kind);
  const entries = useMemo(() => searchLibrary(artifacts, { query, kind: fileKind, folder, sort }), [artifacts, query, fileKind, folder, sort]);
  const rows = useMemo(() => buildCreationRows({ entries, images, books, projects, query, kind, folder, sort }), [entries, images, books, projects, query, kind, folder, sort]);
  const folders = useMemo(() => foldersOf(artifacts), [artifacts]);
  const unsaved = useMemo(() => unsavedArtifactIds(instances), [instances]);
  const drafts = useMemo(() => unsavedNewFiles(instances), [instances]);
  const shown = compact ? rows.slice(0, 6) : rows;

  const create = (k: EditorKind | 'text') => { try { onOpen(openNewFile(k, { folder })); } catch (e) { Alert.alert('Cannot open', (e as Error).message); } };
  const importFile = async () => {
    try {
      const { pickFiles } = require('../../learning/documents');
      const picked: Array<{ path: string; name: string }> | null = await pickFiles();
      if (!picked?.length) return;
      const failures: string[] = [];
      let last: string | undefined;
      for (const f of picked) {
        try {
          const file = await readImportable(f.path, f.name);
          last = useArtifacts.getState().create({ ...file, folder });
        } catch (e) { failures.push((e as Error).message); }
      }
      if (last) onOpenArtifact(last);
      if (failures.length) Alert.alert('Some files were not opened', failures.slice(0, 3).join('\n\n'));
    } catch (e) { Alert.alert('Could not open the file', (e as Error).message); }
  };
  const remove = (a: Artifact) => {
    const open = findEditorInstance(a.id);
    const go = () => Alert.alert('Delete this file?', `"${a.title}" and all ${a.revisions.length} of its versions will be deleted from the library. Exported copies stay where they are.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { if (open) useWidgetInstances.getState().remove(open.id); useArtifacts.getState().remove(a.id); } },
    ]);
    if (open) confirmDiscard({ filter: (id) => id === `widget:${open.id}` || id === `artifact:${a.id}`, action: 'Delete', proceed: go }); else go();
  };
  const exportCopy = async (a: Artifact) => {
    try { const path = await exportArtifact(a, a.revisions.at(-1)!.id); Alert.alert('Export saved', `${path}\n\nThis is a separate copy in your Atlantis workspace folder.`); }
    catch (e) { Alert.alert('Export failed', (e as Error).message); }
  };
  const menuItems = (a: Artifact): MenuItem[] => [
    { id: 'open', label: 'Open', icon: 'folder', onPress: () => onOpenArtifact(a.id) },
    { id: 'rename', label: 'Rename', icon: 'edit-2', onPress: () => setRenaming(a) },
    { id: 'move', label: 'Move to folder', icon: 'folder-plus', onPress: () => setMoving(a) },
    { id: 'duplicate', label: 'Duplicate', icon: 'copy', onPress: () => { try { useArtifacts.getState().duplicate(a.id); } catch (e) { Alert.alert('Could not duplicate', (e as Error).message); } } },
    { id: 'export', label: 'Export a copy', icon: 'download', onPress: () => { void exportCopy(a); } },
    { id: 'delete', label: 'Delete', icon: 'trash-2', danger: true, onPress: () => remove(a) },
  ];
  const newItems: MenuItem[] = projectId ? [
    { id: 'new-project-note', label: 'Project note', icon: 'file-text', onPress: () => goTo('ProjectDocument', { projectId }) },
  ] : [
    { id: 'new-document', label: 'Document', icon: 'file-text', onPress: () => create('document') },
    { id: 'new-sheet', label: 'Spreadsheet', icon: 'grid', onPress: () => create('sheet') },
    { id: 'new-code', label: 'Code file', icon: 'code', onPress: () => create('code') },
    { id: 'new-text', label: 'Plain text', icon: 'type', onPress: () => create('text') },
  ];
  const pickKind = (id: KindFilter) => { setKind(id); if (id === 'image' || id === 'book') setFolder(undefined); };

  const { emptyTitle, emptyText } = emptyCopy(kind, { files: artifacts.length, images: images.length, books: books.length, projectId });

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.row}>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search files, images and books" placeholderTextColor={colors.textMuted} testID="library-search"
          accessibilityLabel="Search files, images and books" style={[styles.search, { color: colors.text, borderColor: colors.border }]} />
        <TouchableOpacity testID="artifact-new" accessibilityRole="button" accessibilityLabel="New file" onPress={() => setCreating(true)} style={[styles.iconButton, { backgroundColor: colors.primary }]}>
          <Icon name="plus" size={SIZES.icon.md} color={colors.background} />
        </TouchableOpacity>
        {!compact && !projectId && (
          <TouchableOpacity testID="library-import" accessibilityRole="button" accessibilityLabel="Open a file from this device" onPress={() => { void importFile(); }} style={[styles.iconButton, { borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }]}>
            <Icon name="upload" size={SIZES.icon.md} color={colors.text} />
          </TouchableOpacity>
        )}
      </View>
      {!!onProjectChange && <ProjectPicker projectId={projectId} projects={projects.filter((p) => !p.githubFolder)} onChange={onProjectChange} />}
      {!!projectId && <ProjectDocuments projectId={projectId} compact={compact} />}
      {!compact && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {KIND_FILTERS.map((f) => <Chip key={f.id} label={f.label} active={kind === f.id} onPress={() => pickKind(f.id)} testID={`library-kind-${f.id}`} />)}
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            {LIBRARY_SORTS.map((s) => <Chip key={s.id} label={s.label} active={sort === s.id} onPress={() => setSort(s.id)} testID={`library-sort-${s.id}`} />)}
          </ScrollView>
          {kind !== 'image' && kind !== 'book' && folders.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All folders" active={folder === undefined} onPress={() => setFolder(undefined)} testID="library-folder-all" />
              <Chip label="Not in a folder" active={folder === ''} onPress={() => setFolder('')} testID="library-folder-top" />
              {folders.map((f) => <Chip key={f} label={f} active={folder === f} onPress={() => setFolder(f)} testID={`library-folder-${f}`} />)}
            </ScrollView>
          )}
        </>
      )}
      {drafts.length > 0 && (
        <View style={styles.drafts}>
          <Text style={[styles.section, { color: colors.textSecondary }]}>Not saved yet</Text>
          {drafts.map((d) => (
            <TouchableOpacity key={d.id} accessibilityRole="button" onPress={() => onOpen(d.id)} style={styles.row} testID="library-draft">
              <Icon name="edit-3" size={SIZES.icon.sm} color={colors.primary} />
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{editorTitle(d)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.fill}>
      <FlatList data={shown} keyExtractor={(e) => e.key} keyboardShouldPersistTaps="handled" ListHeaderComponent={header} scrollEnabled={!compact}
        ListEmptyComponent={(
          <View style={styles.empty} testID="library-empty">
            <Text style={[styles.emptyTitle, { color: colors.text }]}>{emptyTitle}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{emptyText}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <CreationItem row={item} selected={item.artifact?.id === selectedId} unsaved={!!item.artifact && unsaved.has(item.artifact.id)} compact={compact}
            onOpenArtifact={onOpenArtifact} onMenuArtifact={compact ? undefined : setMenuFor} onOpenImage={onOpenImage} onOpenBook={onOpenBook} />
        )} />
      <MenuSheet visible={!!menuFor} title={menuFor?.title ?? ''} items={menuFor ? menuItems(menuFor) : []} onClose={() => setMenuFor(null)} />
      <MenuSheet visible={creating} title="New file" items={newItems} onClose={() => setCreating(false)} />
      <PromptSheet visible={!!renaming} title="Rename" label="File name" initial={renaming?.title} confirm="Rename" onCancel={() => setRenaming(null)}
        onSubmit={(v) => {
          useArtifacts.getState().rename(renaming!.id, v);
          const open = findEditorInstance(renaming!.id);
          if (open) useWidgetInstances.getState().setState(open.id, { ...open.state, title: v, savedTitle: v }, open.dirty);
          setRenaming(null);
        }} />
      <PromptSheet visible={!!moving} title="Move to folder" label="Folder" initial={moving?.folder ?? ''} placeholder="for example Clients/Acme" confirm="Move" allowEmpty
        hint="Use / for a folder inside a folder. Leave empty to take it out of its folder." onCancel={() => setMoving(null)}
        onSubmit={(v) => { useArtifacts.getState().move(moving!.id, v); setMoving(null); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  headerBlock: { gap: SPACING.sm, paddingBottom: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  search: { ...TYPOGRAPHY.body, flex: 1, borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, minHeight: SIZES.pointerTarget + 8 },
  iconButton: { width: SIZES.touchTarget - 4, height: SIZES.touchTarget - 4, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: SPACING.xs, alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: SPACING.md, minHeight: SIZES.pointerTarget, justifyContent: 'center' },
  chipText: { ...TYPOGRAPHY.bodySmall },
  divider: { width: 1, height: 20, marginHorizontal: SPACING.xs },
  drafts: { gap: SPACING.xs },
  section: { ...TYPOGRAPHY.label },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  empty: { gap: SPACING.xs, paddingVertical: SPACING.lg },
  emptyTitle: { ...TYPOGRAPHY.h3 },
});
