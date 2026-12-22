/**
 * The project picker at the top of the library, and, with a project picked, that project's documents. Files saved from the
 * project's chats show in the list below as usual. A protected project shows nothing until it is unlocked, and its
 * documents open behind its PIN gate on the project's own document screen.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import { go } from '../../shell/destinations';
import { isProjectLocked, isProtectedProject, loadProjectDocs, projectById, projectDocRoute, type ProjectDoc } from '../projectFiles';
import { MenuSheet, type MenuItem } from './MenuSheet';
import { projectType } from '../../projects/projectTypes';

/** Runs on focus when inside a navigator, and once otherwise (the library widget can sit outside one). */
function useOnFocus(fn: () => void): void {
  const cb = useCallback(fn, [fn]);
  try { useFocusEffect(cb); } catch { /* not in a navigator */ }
}

export function ProjectPicker({ projectId, projects, onChange }: { projectId?: string; projects: Array<{ id: string; name: string }>; onChange: (id?: string) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const chosen = projectId ? projectById(projectId) : undefined;
  const name = projectId ? chosen?.name ?? 'Project' : undefined;
  const items: MenuItem[] = [
    { id: 'project-all', label: 'All files', icon: 'folder', onPress: () => onChange(undefined) },
    ...projects.map((p) => ({ id: `project-${p.id}`, label: p.name || 'Untitled project', icon: isProtectedProject(p.id) ? 'lock' : projectType(projectById(p.id)?.kind).icon, onPress: () => onChange(p.id) })),
  ];
  if (!projects.length) return null;
  return (
    <>
      <TouchableOpacity testID="library-project" accessibilityRole="button" accessibilityLabel={name ? `Showing files in ${name}. Change project` : 'Showing all files. Pick a project'}
        onPress={() => setOpen(true)} style={[styles.picker, { borderColor: projectId ? colors.primary : colors.border }]}>
        <Icon name={projectId ? projectType(chosen?.kind).icon : 'folder'} size={SIZES.icon.sm} color={projectId ? colors.primary : colors.textSecondary} />
        <Text style={[styles.pickerText, { color: projectId ? colors.primary : colors.textSecondary }]} numberOfLines={1}>{name ?? 'All files'}</Text>
        <Icon name="chevron-down" size={SIZES.icon.sm} color={colors.textSecondary} />
      </TouchableOpacity>
      <MenuSheet visible={open} title="Show files from" items={items} onClose={() => setOpen(false)} />
    </>
  );
}

/** The picked project's documents, or why there are none to show. */
export function ProjectDocuments({ projectId, compact }: { projectId: string; compact?: boolean }) {
  const { colors } = useTheme();
  const [docs, setDocs] = useState<ProjectDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = isProjectLocked(projectId);
  const load = useCallback(() => {
    let live = true;
    setError(null);
    loadProjectDocs(projectId).then((d) => { if (live) setDocs(d); }).catch((e: Error) => { if (live) { setDocs([]); setError(e.message); } });
    return () => { live = false; };
  }, [projectId]);
  // Never show the documents of the project picked before while the newly picked project's list loads.
  useEffect(() => { setDocs(null); setError(null); }, [projectId]);
  useEffect(load, [load]);
  useOnFocus(load);

  if (locked) {
    return (
      <View style={styles.block} testID="library-project-locked">
        <Text style={[styles.meta, { color: colors.textSecondary }]}>This project is protected. Unlock it to see its files here.</Text>
        <TouchableOpacity accessibilityRole="button" testID="library-project-unlock" onPress={() => go('ProjectDetail', { projectId })} style={[styles.action, { borderColor: colors.border }]}>
          <Icon name="unlock" size={SIZES.icon.sm} color={colors.text} />
          <Text style={[styles.actionText, { color: colors.text }]}>Open the project to unlock</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const shown = compact ? (docs ?? []).slice(0, 4) : docs ?? [];
  return (
    <View style={styles.block} testID="library-project-docs">
      <View style={styles.row}>
        <Text style={[styles.section, styles.fill, { color: colors.textSecondary }]}>Project documents</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Write a new project note" testID="library-project-note" onPress={() => go('ProjectDocument', { projectId })} style={styles.small}>
          <Icon name="plus" size={SIZES.icon.sm} color={colors.primary} />
          <Text style={[styles.actionText, { color: colors.primary }]}>Note</Text>
        </TouchableOpacity>
      </View>
      {docs === null && <Text style={[styles.meta, { color: colors.textMuted }]}>Loading</Text>}
      {!!error && <Text style={[styles.meta, { color: colors.error }]}>{error}</Text>}
      {docs !== null && !docs.length && !error && <Text style={[styles.meta, { color: colors.textMuted }]} testID="library-project-docs-empty">No documents in this project yet. Its chats read the documents you add here.</Text>}
      {shown.map((d) => (
        <TouchableOpacity key={d.id} accessibilityRole="button" accessibilityLabel={`Open ${d.name}`} testID={`library-project-doc-${d.id}`}
          onPress={() => { const r = projectDocRoute(projectId, d); go(r.screen, r.params); }} style={[styles.doc, { borderColor: colors.border }]}>
          <Icon name="file-text" size={SIZES.icon.sm} color={colors.textSecondary} />
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{d.name}</Text>
        </TouchableOpacity>
      ))}
      <Text style={[styles.section, { color: colors.textSecondary }]}>Saved from this project's chats</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  picker: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, alignSelf: 'flex-start', borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: SPACING.md, minHeight: SIZES.pointerTarget, maxWidth: '100%' },
  pickerText: { ...TYPOGRAPHY.bodySmall, flexShrink: 1 },
  block: { gap: SPACING.xs },
  section: { ...TYPOGRAPHY.label },
  meta: { ...TYPOGRAPHY.meta },
  name: { ...TYPOGRAPHY.body, flex: 1 },
  doc: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: SPACING.xs },
  action: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, alignSelf: 'flex-start', borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: SPACING.md, minHeight: SIZES.pointerTarget },
  small: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.pointerTarget, paddingHorizontal: SPACING.xs },
  actionText: { ...TYPOGRAPHY.bodySmall },
});
