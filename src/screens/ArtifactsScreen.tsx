/**
 * Artifacts: the workspace for what the AI made: documents, spreadsheets and code files, plus images made in chat and books
 * written for a project. Browse, search, organize and open files without any chat. On a wide window (Windows, tablet,
 * unfolded foldable) the list and the open file sit side by side; on a phone the open file takes the screen and Back returns
 * to the list. The open file is a widget instance, so its edits are kept when the window resizes, the device folds or
 * rotates, or you leave and come back.
 */
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { create } from 'zustand';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { WidgetFrame } from '../widgets/host/WidgetFrame';
import { useWidgetInstances } from '../widgets/host/instances';
import { LibraryBrowser } from '../artifacts/editors/LibraryBrowser';
import '../artifacts/editors/register';
import { openArtifact, openNewFile, type EditorState } from '../artifacts/editorSession';
import type { RootStackParamList } from '../navigation/types';
import { ConnectButton } from '../connect/ConnectButton';

/** Which file the library shows open. Kept in a store so a layout change (fold, resize) never loses it. */
export const useLibraryView = create<{ openId?: string; projectId?: string; setOpen: (id?: string) => void; setProject: (id?: string) => void }>()((set) => ({
  openId: undefined,
  projectId: undefined,
  setOpen: (openId) => set({ openId }),
  setProject: (projectId) => set({ projectId }),
}));

/** Two panes from this width: a list of 360 and a file of at least 480. */
const TWO_PANE_MIN = 840;
const LIST_WIDTH = 360;

export function ArtifactsScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'Artifacts'>>();
  const openId = useLibraryView((s) => s.openId);
  const setOpen = useLibraryView((s) => s.setOpen);
  const projectId = useLibraryView((s) => s.projectId);
  const setProject = useLibraryView((s) => s.setProject);
  const instance = useWidgetInstances((s) => (openId ? s.instances[openId] : undefined));
  const [width, setWidth] = useState(0);
  const wide = width >= TWO_PANE_MIN;

  // A link from a chat or a project opens that file; a chat reply passed as a draft opens as a new document.
  useEffect(() => {
    const { artifactId, draft, projectId: showProject } = route.params ?? {};
    if (showProject !== undefined) setProject(showProject || undefined);
    try {
      if (artifactId) setOpen(openArtifact(artifactId));
      else if (draft) setOpen(openNewFile('document', { title: draft.title, text: draft.text }));
    } catch (e) { Alert.alert('Cannot open', (e as Error).message); }
  }, [route.params, setOpen, setProject]);

  const openArt = (id: string) => { try { setOpen(openArtifact(id)); } catch (e) { Alert.alert('Cannot open', (e as Error).message); } };
  const selectedId = (instance?.state as EditorState | undefined)?.artifactId;
  const showingFile = !!instance;
  const back = () => { if (navigation.canGoBack?.() !== false) navigation.goBack(); };

  const openImage = (image: { id: string }) => navigation.navigate('Gallery', { imageId: image.id });
  const openBook = (book: { projectId: string }) => navigation.navigate('ProjectDetail', { projectId: book.projectId });
  const list = <LibraryBrowser onOpen={setOpen} onOpenArtifact={openArt} onOpenImage={openImage} onOpenBook={openBook} selectedId={selectedId} projectId={projectId} onProjectChange={setProject} />;
  const file = instance
    ? <WidgetFrame key={instance.id} instanceId={instance.id} presentation={wide ? 'workspace' : 'standalone'} onClosed={() => setOpen(undefined)} />
    : (
      <View style={styles.placeholder} testID="artifacts-placeholder">
        <Icon name="folder" size={SIZES.icon.md} color={colors.textMuted} />
        <Text style={[styles.placeholderText, { color: colors.textSecondary }]}>Pick a file to open it here, or make a new one with +.</Text>
      </View>
    );
  const fileView = !wide && showingFile;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top', 'bottom']} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={fileView ? 'Back to files' : 'Back'} testID={fileView ? 'artifacts-back-to-list' : 'artifacts-back'}
          onPress={fileView ? () => setOpen(undefined) : back} style={styles.back}>
          <Icon name="arrow-left" size={SIZES.icon.md} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Artifacts</Text>
        <ConnectButton />
      </View>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {wide ? (
          <View style={styles.panes}>
            <View style={[styles.listPane, { borderRightColor: colors.border }]}>{list}</View>
            <View style={styles.filePane}>{file}</View>
          </View>
        ) : (
          <View style={styles.single}>{showingFile ? file : list}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: SIZES.topBar, paddingHorizontal: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  panes: { flex: 1, flexDirection: 'row', minHeight: 0 },
  listPane: { width: LIST_WIDTH, padding: SPACING.md, borderRightWidth: StyleSheet.hairlineWidth },
  filePane: { flex: 1, minWidth: SIZES.minPane, padding: SPACING.md },
  single: { flex: 1, padding: SPACING.md, minHeight: 0 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, padding: SPACING.lg },
  placeholderText: { ...TYPOGRAPHY.body, textAlign: 'center' },
});
