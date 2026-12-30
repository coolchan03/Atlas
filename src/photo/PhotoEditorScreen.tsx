/**
 * Photo editor: open a picture, paint over a part, and change only that part. The drawing page does the pixel work, the
 * image model repaints where the device can, and every saved edit is a new gallery picture, so the original stays.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';
import RNFS from 'react-native-fs';
import { useNavigation } from '@react-navigation/native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useWideLayout } from '../hooks/useWideLayout';
import { ISOLATED_PAGE_PROPS } from '../services/sandbox/isolation';
import { useAppStore } from '../stores/appStore';
import { imageGenerationService } from '../services/imageGenerationService';
import { pickPicture } from '../services/pickPicture';
import { shareItem } from '../utils/shareItem';
import { logIgnored } from '../utils/logIgnored';
import { useNearbyRouteParams } from '../connect/navigationContexts';
import { editorPage, parseEditorMessage, type EditorState } from './editorPage';
import { pictureAsDataUrl, repaintSelection, repaintSupport, saveEditedPicture, type RepaintSupport } from './repaint';
import { ChangePanels, RepaintPanel, SelectPanel, type SelectTool } from './EditorTools';

type Navigation = { navigate: (route: string, params?: object) => void };
const EMPTY: EditorState = { type: 'state', selected: false, canUndo: false, canRedo: false, width: 0, height: 0 };

export const PhotoEditorScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const wide = useWideLayout(1100);
  const navigation = useNavigation() as unknown as Navigation;
  const params = useNearbyRouteParams<{ imagePath?: string }>();
  const activeImageModelId = useAppStore((s) => s.activeImageModelId);

  const web = useRef<any>(null);
  const pageReady = useRef(false);
  const waiting = useRef<string | null>(null);
  const wanted = useRef<'save' | 'share' | null>(null);
  const ask = useRef<{ words: string; strength: number } | null>(null);
  const [hasPicture, setHasPicture] = useState(false);
  const [state, setState] = useState<EditorState>(EMPTY);
  const [tool, setTool] = useState<SelectTool>('brush');
  const [size, setSize] = useState(40);
  const [support, setSupport] = useState<RepaintSupport>({ kind: 'absent' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');

  const html = useMemo(() => editorPage(colors.surface, colors.primary), [colors.surface, colors.primary]);
  const run = useCallback((call: string) => { web.current?.injectJavaScript(`window.photo.${call}; true;`); }, []);

  useEffect(() => { repaintSupport().then(setSupport).catch(logIgnored('repaintSupport')); }, [activeImageModelId]);
  useEffect(() => imageGenerationService.subscribe((s) => {
    setStatus(s.progress?.step ? `Step ${s.progress.step} of ${s.progress.totalSteps}` : s.status ?? '');
  }), []);

  const open = useCallback(async (uri: string) => {
    setMessage('');
    try {
      const data = await pictureAsDataUrl(uri);
      setHasPicture(true);
      setNote('');
      if (pageReady.current) run(`load(${JSON.stringify(data)})`);
      else waiting.current = data;
    } catch { setMessage('This picture could not be opened.'); }
  }, [run]);
  useEffect(() => { if (params?.imagePath) open(params.imagePath).catch(logIgnored('open picture')); }, [params?.imagePath, open]);

  const pick = async (source: 'camera' | 'library') => {
    const picked = await pickPicture(source);
    if (picked.error) setMessage(picked.error);
    else if (picked.asset?.uri) await open(picked.asset.uri);
  };

  const finish = async (dataUrl: string) => {
    const action = wanted.current;
    wanted.current = null;
    try {
      if (action === 'share') {
        const file = `${RNFS.CachesDirectoryPath}/edited-${Date.now()}.png`;
        await RNFS.writeFile(file, dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
        await shareItem({ title: 'Edited picture', file });
      } else if (action === 'save') {
        await saveEditedPicture(dataUrl, { width: state.width, height: state.height, note });
        setMessage('Saved to your gallery as a new picture.');
      }
    } catch (e) { setMessage(String((e as Error)?.message || e)); }
  };

  const repaint = async (request: { image: string; mask: string }) => {
    const wants = ask.current;
    if (!wants || support.kind !== 'ready') return;
    try {
      const painted = await repaintSelection({ ...request, prompt: wants.words, strength: wants.strength, side: support.side });
      if (painted) { run(`applyRepaint(${JSON.stringify(painted)})`); setNote(wants.words); }
    } catch (e) { setMessage(String((e as Error)?.message || e)); } finally { setBusy(false); }
  };

  const onMessage = (raw: string) => {
    const got = parseEditorMessage(raw);
    if (!got) return;
    if (got.type === 'ready') {
      pageReady.current = true;
      if (waiting.current) run(`load(${JSON.stringify(waiting.current)})`);
      waiting.current = null;
    } else if (got.type === 'state') setState(got);
    else if (got.type === 'export') finish(got.dataUrl).catch(logIgnored('finish edit'));
    else if (got.type === 'repaint') repaint(got).catch(logIgnored('repaint'));
    else if (got.type === 'error') { setMessage(got.message); setBusy(false); }
  };

  // While a repaint runs, nothing may move the picture or the selection it will be put back into.
  const change = (call: string) => { if (!busy) run(call); };
  const locked = busy ? 'none' as const : 'auto' as const;
  const startRepaint = (words: string, strength: number) => {
    if (support.kind !== 'ready') return;
    ask.current = { words, strength };
    setMessage(''); setBusy(true);
    run(`repaint(${support.side})`);
  };
  const exportFor = (action: 'save' | 'share') => { wanted.current = action; setMessage(''); run('export()'); };
  const chooseTool = (next: SelectTool) => { setTool(next); run(`tool('${next}')`); };
  const chooseSize = (next: number) => { setSize(next); run(`brush(${next})`); };

  const canvas = (
    <View style={[styles.canvasColumn, wide.isWide && styles.canvasWide]}>
      <View style={[styles.canvas, { height: Math.max(260, height * (wide.isWide ? 0.7 : 0.45)) }]} pointerEvents={locked}>
        <WebView ref={web} originWhitelist={['*']} source={{ html }} javaScriptEnabled {...ISOLATED_PAGE_PROPS} onMessage={(e: { nativeEvent: { data: string } }) => onMessage(e.nativeEvent.data)} testID="photo-editor-canvas" />
      </View>
      <View style={styles.actions}>
        <Button title="Undo" variant="outline" size="small" onPress={() => run('undo()')} disabled={!state.canUndo || busy} testID="edit-undo" />
        <Button title="Redo" variant="outline" size="small" onPress={() => run('redo()')} disabled={!state.canRedo || busy} testID="edit-redo" />
        <Button title="Save" size="small" onPress={() => exportFor('save')} disabled={busy} testID="edit-save" />
        <Button title="Share" variant="outline" size="small" onPress={() => exportFor('share')} disabled={busy} testID="edit-share" />
      </View>
      {!!message && <Text style={styles.message} testID="edit-message">{message}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Photo editor" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} testID="photo-editor">
        <View style={styles.actions}>
          <Button title={hasPicture ? 'Open another' : 'Open a photo'} variant={hasPicture ? 'outline' : 'primary'} size="small" disabled={busy} onPress={() => pick('library').catch(logIgnored('pick(library)'))} testID="edit-open" />
          <Button title="Take a photo" variant="outline" size="small" disabled={busy} onPress={() => pick('camera').catch(logIgnored('pick(camera)'))} testID="edit-camera" />
          <Button title="From your gallery" variant="outline" size="small" disabled={busy} onPress={() => navigation.navigate('Gallery')} testID="edit-from-gallery" />
        </View>
        {!hasPicture && <Text style={styles.hint} testID="edit-empty">Open a picture, paint over a part of it, then change just that part. Your original is never overwritten.</Text>}
        {!hasPicture && !!message && <Text style={styles.message}>{message}</Text>}
        {hasPicture && (
          <View style={wide.isWide ? styles.panes : styles.stack}>
            {canvas}
            <View style={[styles.stack, wide.isWide && styles.toolsWide]}>
              <View pointerEvents={locked} style={busy && styles.locked}>
                <SelectPanel tool={tool} size={size} onTool={chooseTool} onSize={chooseSize} run={change} />
              </View>
              <RepaintPanel support={support} selected={state.selected} busy={busy} status={status} onRepaint={startRepaint}
                onCancel={() => { imageGenerationService.cancelGeneration().catch(logIgnored('cancel repaint')); }}
                onChooseModel={() => navigation.navigate('Main', { screen: 'ModelsTab', params: { initialTab: 'image' } })} />
              <View pointerEvents={locked} style={[styles.stack, busy && styles.locked]}>
                <ChangePanels run={change} selected={state.selected} />
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.md },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  message: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  stack: { gap: SPACING.md },
  locked: { opacity: 0.4 },
  panes: { flexDirection: 'row' as const, gap: SPACING.md, alignItems: 'flex-start' as const },
  canvasColumn: { gap: SPACING.sm },
  canvasWide: { flex: 3 },
  toolsWide: { flex: 2 },
  canvas: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, overflow: 'hidden' as const, backgroundColor: colors.surface },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
});
