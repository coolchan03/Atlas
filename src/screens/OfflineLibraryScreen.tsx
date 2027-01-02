import React, { useState } from 'react';
import { StyleSheet, ActivityIndicator, Alert, BackHandler, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInWideFrame } from '../components/WideFrameContext';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { useTheme } from '../theme';
import { useWideLayout } from '../hooks/useWideLayout';
import { AddonsSection } from '../components/AddonsSection';
import { AtlasPacksSection } from '../components/AtlasPacksSection';
import { whatToTry } from '../utils/whatToTry';
import {
  useOfflineLibrary, addLibraryFile, removeLibraryFile, searchLibrary, readArticle, libraryAvailable, LibraryHit,
} from '../atlasTools/offlineLibrary';
import { EmptyState } from '../components/EmptyState';
import { ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ConnectButton } from '../connect/ConnectButton';

const COLOR_FFF = ON_COLOR;
const uiStyles = StyleSheet.create({
  flexOne: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md + SPACING.xxs, borderBottomWidth: 1 },
  backButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', marginRight: SPACING.sm },
  headerTitle: { ...TYPOGRAPHY.h2, flex: 1 },
  articleContent: { padding: SPACING.lg + SPACING.xxs, paddingBottom: SPACING.xxl * 3 + SPACING.xs },
  articleTitle: { fontSize: FONT_SIZE.subtitle, lineHeight: 24 },
  listContent: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 3 + SPACING.xl },
  section: { marginBottom: SPACING.md },
  sectionTitle: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  description: { fontSize: FONT_SIZE.compact, lineHeight: 19, marginTop: SPACING.xs + SPACING.xxs },
  topGap: { marginTop: SPACING.md },
  button: { borderRadius: 8, padding: SPACING.md, alignItems: 'center', minHeight: SIZES.touchTarget },
  buttonText: { color: COLOR_FFF, fontWeight: '400' },
  categoryTitle: { fontSize: FONT_SIZE.compact, marginBottom: SPACING.xs + SPACING.xxs },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  categoryRowText: { flex: 1, marginHorizontal: SPACING.md },
  small: { fontSize: FONT_SIZE.small },
  chevron: { marginLeft: SPACING.xs, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  articleRow: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginBottom: SPACING.sm },
  row: { flexDirection: 'row' },
  rowButton: { borderRadius: 8, padding: SPACING.sm + SPACING.xxs, minHeight: SIZES.touchTarget },
  mlSmall: { marginLeft: SPACING.sm },
  openButton: { borderRadius: 8, paddingHorizontal: SPACING.md + SPACING.xxs, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  articleListRow: { paddingVertical: SPACING.sm + SPACING.xxs, borderBottomWidth: 1 },
  retryButton: { marginTop: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  errorCard: { borderWidth: 1 },
  articleRowTitle: { fontSize: FONT_SIZE.bodyLarge },
  articleRowMeta: { fontSize: FONT_SIZE.compact },
});


const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);
const isDownloadedFile = (uri: string): boolean => uri.startsWith('/') && uri.includes('/zim/');
const errorText = (e: unknown): string => String((e as { message?: string })?.message || e);

/** Settings > Offline library: add Kiwix .zim files, search them, read articles. */
export const OfflineLibraryScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const inWideFrame = useInWideFrame();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const wide = useWideLayout();
  const files = useOfflineLibrary((s) => s.files);
  const toggle = useOfflineLibrary((s) => s.toggle);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<LibraryHit[] | null>(null);
  const [article, setArticle] = useState<{ title: string; text: string } | null>(null);
  const [deleteState, setDeleteState] = useState<{ uri: string; title: string; mode: 'delete' | 'remove-entry'; message: string } | null>(null);
  const [busyUri, setBusyUri] = useState<string | null>(null);

  const removeEntryOnly = async (uri: string, title: string) => {
    setBusyUri(uri); setDeleteState(null);
    try {
      await removeLibraryFile(uri);
      setDeleteState((s) => (s?.uri === uri ? null : s));
    } catch (e: any) {
      setDeleteState({ uri, title, mode: 'remove-entry', message: `Could not remove ${title} from the library: ${errorText(e)}. The entry is kept so you can retry.` });
    } finally { setBusyUri(null); }
  };

  const deleteFileAndEntry = async (uri: string, title: string) => {
    setBusyUri(uri); setDeleteState(null);
    try {
      try { await RNFS.unlink(uri); }
      catch (e: any) {
        if (!/ENOENT|no such file/i.test(errorText(e))) {
          setDeleteState({ uri, title, mode: 'delete', message: `Could not delete the file for ${title}: ${errorText(e)}. The library entry is kept so you can retry.` });
          return;
        }
      }
      try { await removeLibraryFile(uri); }
      catch (e: any) {
        setDeleteState({ uri, title, mode: 'remove-entry', message: `The file for ${title} was deleted, but its library entry could not be removed: ${errorText(e)}.` });
      }
    } finally { setBusyUri(null); }
  };

  const retryDelete = () => {
    if (!deleteState) return;
    if (deleteState.mode === 'delete') void deleteFileAndEntry(deleteState.uri, deleteState.title);
    else void removeEntryOnly(deleteState.uri, deleteState.title);
  };

  const askRemove = (f: { uri: string; title: string }) => {
    if (!isDownloadedFile(f.uri)) {
      Alert.alert('Remove from library?', `${f.title} stays on this device. Only the library entry is removed.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove from library', onPress: () => { void removeEntryOnly(f.uri, f.title); } },
      ]);
      return;
    }
    Alert.alert('Remove from library?', f.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove from library', onPress: () => { void removeEntryOnly(f.uri, f.title); } },
      { text: 'Delete the file', style: 'destructive', onPress: () => { void deleteFileAndEntry(f.uri, f.title); } },
    ]);
  };

  const add = async () => {
    try {
      const res = await pick({ mode: 'open', requestLongTermAccess: true, type: [types.allFiles], allowMultiSelection: true });
      setBusy(true);
      for (const f of res) {
        if (!/\.zim$/i.test(f.name || '')) { Alert.alert('Not a .zim file', `${f.name} is not a Kiwix .zim file.`); continue; }
        try { await addLibraryFile(f.uri); } catch (e: any) { Alert.alert('Could not open', `${f.name}: ${e?.message || e}`); }
      }
    } catch (e: any) {
      if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED)) Alert.alert('Error', whatToTry(e));
    } finally { setBusy(false); }
  };

  const doSearch = async () => {
    if (!q.trim()) return;
    setBusy(true); setArticle(null);
    try { setHits(await searchLibrary(q.trim(), 10)); } catch (e: any) { Alert.alert('Search failed', whatToTry(e)); } finally { setBusy(false); }
  };

  // System Back closes an open article first, like the header arrow, instead of leaving the screen.
  useFocusEffect(React.useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (article) { setArticle(null); return true; }
      return false;
    });
    return () => sub.remove();
  }, [article]));

  const card = { backgroundColor: colors.surface, borderRadius: 10, padding: SPACING.md + SPACING.xxs, marginBottom: SPACING.md };
  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      {!embedded && (!inWideFrame || article) && (
        <View style={[uiStyles.headerRow, { borderBottomColor: colors.border }]}>
          <TouchableOpacity accessibilityLabel={article ? 'Back to library' : 'Go back'} accessibilityRole="button" testID="offline-back" onPress={() => (article ? setArticle(null) : navigation.goBack())} style={uiStyles.backButton}><Icon name="arrow-left" size={20} color={colors.text} /></TouchableOpacity>
          <Text style={[{ color: colors.text }, uiStyles.headerTitle]} numberOfLines={1}>{article ? article.title : 'Offline library'}</Text>
          {(busy || !!busyUri) && <ActivityIndicator color={colors.primary} />}
          <ConnectButton />
        </View>
      )}
      {article ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[uiStyles.articleContent, wide.column]}>
          <Text style={[{ color: colors.text }, uiStyles.articleTitle]}>{article.text}</Text>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={[uiStyles.listContent, wide.column]} keyboardShouldPersistTaps="handled">
          {!libraryAvailable() && <Text style={[{ color: colors.error }, uiStyles.section]}>The offline library module is missing from this build.</Text>}
          <View style={card}>
            <Text style={[{ color: colors.text }, uiStyles.sectionTitle]}>What this is</Text>
            <Text style={[{ color: colors.textSecondary }, uiStyles.description]}>
              Download add-ons below, or add Kiwix .zim files you already have on this device (the PC build script saves them in the 10_Kiwix folder) - those stay where they are. Then turn on "Offline library" in an agent's tools (or the chat tools menu) and the AI can look things up with no internet.
            </Text>
            <TouchableOpacity onPress={add} disabled={busy} accessibilityRole="button" accessibilityLabel="Add .zim files from this device" accessibilityState={{ disabled: busy, busy }} testID="offline-add" style={[uiStyles.topGap, { backgroundColor: colors.primary }, uiStyles.button]}>
              <Text style={uiStyles.buttonText}>Add .zim files from this device</Text>
            </TouchableOpacity>
          </View>

          <AtlasPacksSection />
          <AddonsSection />

          {files.length > 0 && <Text style={[{ color: colors.textSecondary }, uiStyles.categoryTitle]}>Your library</Text>}
          {files.map((f) => (
            <View key={f.uri} style={[card, uiStyles.rowCenter]}>
              <Icon name="book" size={20} color={colors.primary} />
              <View style={uiStyles.categoryRowText}>
                <Text style={[{ color: colors.text }, uiStyles.sectionTitle]}>{f.title}</Text>
                <Text style={[{ color: colors.textSecondary }, uiStyles.small]}>
                  {f.articles.toLocaleString()} articles · {gb(f.bytes)}{f.language ? ` · ${f.language}` : ''}{f.fulltext ? '' : ' · title search only'}
                </Text>
              </View>
              <Switch accessibilityLabel={`Use ${f.title}`} value={f.enabled} onValueChange={() => toggle(f.uri)} />
              <TouchableOpacity onPress={() => askRemove(f)} disabled={busyUri === f.uri} style={uiStyles.chevron} accessibilityRole="button" accessibilityLabel={`Remove ${f.title}`} testID={`offline-remove-${f.title}`}><Icon name="x" size={18} color={colors.textMuted} /></TouchableOpacity>
            </View>
          ))}

          {deleteState && (
            <View style={[card, uiStyles.errorCard, { borderColor: colors.error }]} testID="offline-delete-error" accessibilityRole="alert">
              <Text style={[{ color: colors.error }, uiStyles.small]}>{deleteState.message}</Text>
              <TouchableOpacity onPress={retryDelete} accessibilityRole="button" accessibilityLabel="Retry removing library entry" testID="offline-delete-retry" style={uiStyles.retryButton}>
                <Text style={[{ color: colors.primary }, uiStyles.small]}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {files.length > 0 && (
            <View style={card}>
              <Text style={[{ color: colors.text }, uiStyles.articleRow]}>Search</Text>
              <View style={uiStyles.row}>
                <TextInput
                  value={q} onChangeText={setQ} onSubmitEditing={doSearch} returnKeyType="search"
                  accessibilityLabel="Search offline library"
                  placeholder="e.g. tetanus, solar charge controller" placeholderTextColor={colors.textMuted}
                  style={[uiStyles.flexOne, { backgroundColor: colors.background, color: colors.text }, uiStyles.rowButton]}
                />
                <TouchableOpacity accessibilityLabel="Search offline library" accessibilityRole="button" testID="offline-search" onPress={doSearch} style={[uiStyles.mlSmall, { backgroundColor: colors.primary }, uiStyles.openButton]}>
                  <Icon name="search" size={18} color={ON_COLOR} />
                </TouchableOpacity>
              </View>
              {hits?.length === 0 && <EmptyState icon="search" title="No results" body="Try a different word, or check the spelling." />}
              {hits?.map((h, i) => (
                <TouchableOpacity key={`${h.uri}-${h.path}-${i}`} style={[uiStyles.articleListRow, { borderBottomColor: colors.border }]}
                  accessibilityRole="button" accessibilityLabel={`Open ${h.title} from ${h.library}`}
                  onPress={async () => { setBusy(true); try { setArticle(await readArticle(h.uri, h.path, 60000)); } catch (e: any) { Alert.alert('Could not open', whatToTry(e)); } finally { setBusy(false); } }}>
                  <Text style={[{ color: colors.text }, uiStyles.articleRowTitle]}>{h.title}</Text>
                  <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{h.library}</Text>
                  {!!h.snippet && <Text style={[{ color: colors.textSecondary }, uiStyles.articleRowMeta]} numberOfLines={2}>{h.snippet.replace(/<[^>]+>/g, '')}</Text>}
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};
