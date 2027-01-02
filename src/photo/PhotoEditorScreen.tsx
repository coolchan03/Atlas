/**
 * Photo editor and drawing studio: start a blank drawing or open a photo, draw with colours, fill, erase,
 * work in layers, add pictures and emojis on top, and ask the model to describe the drawing or change it
 * to what the person asks for. The drawing page does the pixel work, the vision model describes, the image
 * model improves, and every saved picture is a new gallery entry so the original stays.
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
import { askAboutPicture } from '../services/pictureAsk';
import { pickPicture } from '../services/pickPicture';
import { shareItem } from '../utils/shareItem';
import { resolveDocumentPath } from '../utils/resolveDocumentPath';
import { logIgnored } from '../utils/logIgnored';
import { useNearbyRouteParams } from '../connect/navigationContexts';
import { editorPage, parseEditorMessage, type EditorState } from './editorPage';
import { pictureAsDataUrl, repaintSelection, repaintSupport, saveEditedPicture, type RepaintSupport } from './repaint';
import { ChangePanels, RepaintPanel, SelectPanel, type SelectTool } from './EditorTools';
import { DrawingAiPanel, DrawPanel, LayersPanel } from './DrawingPanels';
import {
  DEFAULT_DRAW_COLOUR, DEFAULT_DRAW_SIZE, DEFAULT_SELECT_SIZE, DEFAULT_SHAPE_FILL, IMPROVE_STRENGTH,
  askDrawingPrompt, cleanChangeRequest, cleanDrawingText, describeDrawingPrompt, improveDrawingPrompt, type DrawTool,
} from './drawing';

type Navigation = { navigate: (route: string, params?: object) => void };
type EditorTool = SelectTool | DrawTool;
type DraftAction = 'save' | 'share' | 'describe' | 'ask-llm' | 'improve';
const EMPTY: EditorState = { type: 'state', selected: false, canUndo: false, canRedo: false, width: 0, height: 0, layers: [], activeLayer: 0, sticker: false };
const errorText = (e: unknown): string => String((e as Error)?.message || e);
const isSelectTool = (t: EditorTool): t is SelectTool => t === 'brush' || t === 'box' || t === 'erase';

interface ToolColumnProps {
  wide: boolean;
  busy: boolean;
  locked: 'none' | 'auto';
  selectTool: SelectTool | null;
  drawTool: DrawTool | null;
  selectSize: number;
  drawSize: number;
  colour: string;
  shapeFill: boolean;
  sticker: boolean;
  description: string;
  change: string;
  question: string;
  answer: string;
  improved: string | null;
  improvedSaved: boolean;
  hasImageModel: boolean;
  status: string;
  support: RepaintSupport;
  selected: boolean;
  layerNames: string[];
  activeLayerIndex: number;
  onChooseTool: (tool: EditorTool) => void;
  onChooseColour: (value: string) => void;
  onChooseDrawSize: (size: number) => void;
  onChooseSelectSize: (size: number) => void;
  onShapeFill: (on: boolean) => void;
  onQuestion: (text: string) => void;
  onAsk: () => void;
  onAddImage: () => void;
  onAddEmoji: (emoji: string) => void;
  onBigger: () => void;
  onSmaller: () => void;
  onRemoveSticker: () => void;
  onAddLayer: () => void;
  onDeleteLayer: () => void;
  onSelectLayer: (index: number) => void;
  onDescribe: () => void;
  onChange: (text: string) => void;
  onImprove: () => void;
  onUseImproved: () => void;
  onSaveImproved: () => void;
  onChooseImageModel: () => void;
  onRepaint: (words: string, strength: number) => void;
  onCancelRepaint: () => void;
  runChange: (call: string) => void;
}

/** The right-hand tool column: drawing and layers, the describe/improve model panels, and the retouch tools. */
const ToolColumn: React.FC<{ p: ToolColumnProps }> = ({ p }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.stack, p.wide && styles.toolsWide]}>
      <View pointerEvents={p.locked} style={[styles.stack, p.busy && styles.locked]}>
        <DrawPanel
          tool={p.drawTool} colour={p.colour} size={p.drawSize} shapeFill={p.shapeFill} sticker={p.sticker}
          onTool={p.onChooseTool} onColour={p.onChooseColour} onSize={p.onChooseDrawSize} onShapeFill={p.onShapeFill}
          onAddImage={p.onAddImage} onAddEmoji={p.onAddEmoji}
          onBigger={p.onBigger} onSmaller={p.onSmaller} onRemoveSticker={p.onRemoveSticker}
        />
        <LayersPanel
          layers={p.layerNames} active={p.activeLayerIndex}
          onAdd={p.onAddLayer} onDelete={p.onDeleteLayer} onSelect={p.onSelectLayer}
        />
      </View>
      <DrawingAiPanel
        busy={p.busy} status={p.status} description={p.description} change={p.change}
        question={p.question} answer={p.answer}
        improved={p.improved} improvedSaved={p.improvedSaved} hasImageModel={p.hasImageModel}
        onDescribe={p.onDescribe} onChange={p.onChange} onQuestion={p.onQuestion} onAsk={p.onAsk}
        onImprove={p.onImprove} onUseImproved={p.onUseImproved} onSaveImproved={p.onSaveImproved}
        onChooseImageModel={p.onChooseImageModel}
      />
      <View pointerEvents={p.locked} style={[styles.stack, p.busy && styles.locked]}>
        <SelectPanel tool={p.selectTool} size={p.selectSize} onTool={p.onChooseTool} onSize={p.onChooseSelectSize} run={p.runChange} />
        <RepaintPanel support={p.support} selected={p.selected} busy={p.busy} status={p.status} onRepaint={p.onRepaint}
          onCancel={p.onCancelRepaint} onChooseModel={p.onChooseImageModel} />
        <ChangePanels run={p.runChange} selected={p.selected} />
      </View>
    </View>
  );
};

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
  const blankWaiting = useRef(false);
  const wanted = useRef<DraftAction | null>(null);
  const ask = useRef<{ words: string; strength: number } | null>(null);
  const improveSide = useRef(0);
  const [hasPicture, setHasPicture] = useState(false);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<EditorState>(EMPTY);
  const [tool, setTool] = useState<EditorTool>('draw');
  const [selectSize, setSelectSize] = useState(DEFAULT_SELECT_SIZE);
  const [drawSize, setDrawSize] = useState(DEFAULT_DRAW_SIZE);
  const [colour, setColour] = useState(DEFAULT_DRAW_COLOUR);
  const [shapeFill, setShapeFill] = useState(DEFAULT_SHAPE_FILL);
  const [description, setDescription] = useState('');
  const [change, setChange] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [improved, setImproved] = useState<string | null>(null);
  const [improvedSaved, setImprovedSaved] = useState(false);
  const [improvedSize, setImprovedSize] = useState({ width: 0, height: 0 });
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

  const clearDraftResult = () => { setDescription(''); setAnswer(''); setImproved(null); setImprovedSaved(false); setImprovedSize({ width: 0, height: 0 }); };

  const open = useCallback(async (uri: string) => {
    setMessage('');
    try {
      const data = await pictureAsDataUrl(uri);
      setHasPicture(true); setNote(''); clearDraftResult();
      blankWaiting.current = false;
      if (pageReady.current) run(`load(${JSON.stringify(data)})`);
      else waiting.current = data;
    } catch { setMessage('This picture could not be opened.'); }
  }, [run]);
  useEffect(() => { if (params?.imagePath) open(params.imagePath).catch(logIgnored('open picture')); }, [params?.imagePath, open]);

  const startBlank = () => {
    if (busy) return;
    setMessage(''); setNote(''); clearDraftResult();
    setHasPicture(true);
    if (pageReady.current) run('newCanvas()');
    else { waiting.current = null; blankWaiting.current = true; }
  };

  const pick = async (source: 'camera' | 'library') => {
    const picked = await pickPicture(source);
    if (picked.error) setMessage(picked.error);
    else if (picked.asset?.uri) await open(picked.asset.uri);
  };

  const describeDrawing = async (dataUrl: string): Promise<string> => {
    if (!dataUrl.startsWith('data:image/')) throw new Error('The drawing could not be read.');
    const file = `${RNFS.CachesDirectoryPath}/drawing-draft-${Date.now()}.png`;
    try {
      await RNFS.writeFile(file, dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      const text = cleanDrawingText(await askAboutPicture({ uri: file, mimeType: 'image/png' }, describeDrawingPrompt(), 'Describing your drawing'));
      if (!text) throw new Error('The model did not describe the drawing. Try again.');
      setDescription(text);
      return text;
    } finally {
      await RNFS.unlink(file).catch(logIgnored('drawing draft temp file'));
    }
  };

  const askDrawing = async (dataUrl: string): Promise<string> => {
    if (!dataUrl.startsWith('data:image/')) throw new Error('The drawing could not be read.');
    const file = `${RNFS.CachesDirectoryPath}/drawing-ask-${Date.now()}.png`;
    try {
      await RNFS.writeFile(file, dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      const text = cleanDrawingText(await askAboutPicture({ uri: file, mimeType: 'image/png' }, askDrawingPrompt(question), 'Asking the model about your drawing'));
      if (!text) throw new Error('The model did not answer. Try again.');
      setAnswer(text);
      return text;
    } finally {
      await RNFS.unlink(file).catch(logIgnored('drawing ask temp file'));
    }
  };

  const applyDraftEdit = async (request: { image: string; mask: string }) => {
    const instruction = cleanChangeRequest(change);
    const side = improveSide.current;
    if (!instruction || side <= 0) { setBusy(false); return; }
    try {
      const painted = await repaintSelection({
        image: request.image, mask: request.mask,
        prompt: improveDrawingPrompt(instruction, description), strength: IMPROVE_STRENGTH, side,
      });
      if (painted) { setImproved(painted); setImprovedSaved(false); setImprovedSize({ width: side, height: side }); setMessage(''); }
      else {
        const error = imageGenerationService.getState().error;
        if (error) setMessage(error);
      }
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  };

  const improveFromDraft = async (draftDataUrl: string) => {
    try {
      let seen = description.trim();
      if (!seen) seen = await describeDrawing(draftDataUrl);
      const result = await imageGenerationService.generateImage({ prompt: improveDrawingPrompt(cleanChangeRequest(change), seen) });
      if (!result?.imagePath) {
        const error = imageGenerationService.getState().error;
        setMessage(error || 'The improved picture could not be made this time.');
        return;
      }
      const data = await pictureAsDataUrl(`file://${resolveDocumentPath(result.imagePath)}`);
      setImproved(data); setImprovedSaved(true);
      setImprovedSize({ width: result.width || 0, height: result.height || 0 });
      setMessage('The improved picture was saved to your gallery.');
    } catch (e) { setMessage(errorText(e)); }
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
      } else if (action === 'describe') {
        await describeDrawing(dataUrl); setMessage('');
      } else if (action === 'ask-llm') {
        await askDrawing(dataUrl); setMessage('');
      } else if (action === 'improve') {
        await improveFromDraft(dataUrl);
      }
    } catch (e) { setMessage(errorText(e)); }
    finally { if (action === 'describe' || action === 'ask-llm' || action === 'improve') setBusy(false); }
  };

  const repaint = async (request: { image: string; mask: string }) => {
    const wants = ask.current;
    if (!wants || support.kind !== 'ready') { setBusy(false); return; }
    try {
      const painted = await repaintSelection({ ...request, prompt: wants.words, strength: wants.strength, side: support.side });
      if (painted) { run(`applyRepaint(${JSON.stringify(painted)})`); setNote(wants.words); }
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  };

  const onMessage = (raw: string) => {
    const got = parseEditorMessage(raw);
    if (!got) return;
    if (got.type === 'ready') {
      pageReady.current = true; setReady(true);
      if (waiting.current) { const data = waiting.current; waiting.current = null; run(`load(${JSON.stringify(data)})`); }
      else if (blankWaiting.current) { blankWaiting.current = false; run('newCanvas()'); }
    } else if (got.type === 'state') setState(got);
    else if (got.type === 'export') finish(got.dataUrl).catch(logIgnored('finish edit'));
    else if (got.type === 'repaint') repaint(got).catch(logIgnored('repaint'));
    else if (got.type === 'draft-edit') applyDraftEdit(got).catch(logIgnored('draft edit'));
    else if (got.type === 'error') { setMessage(got.message); setBusy(false); }
  };

  // While a repaint or model run is working, nothing may move the picture or the drawing it uses.
  const notReady = () => setMessage('The drawing is still loading. Try again in a moment.');
  const changeRun = (call: string) => { if (!busy && ready) run(call); };
  const editingOff = busy || !ready;
  const locked = busy ? 'none' as const : 'auto' as const;
  const startRepaint = (words: string, strength: number) => {
    if (support.kind !== 'ready') return;
    if (!ready) { notReady(); return; }
    ask.current = { words, strength };
    setMessage(''); setBusy(true);
    run(`repaint(${support.side})`);
  };
  const exportFor = (action: 'save' | 'share') => { if (busy) return; if (!ready) { notReady(); return; } wanted.current = action; setMessage(''); run('export()'); };
  const requestDescribe = () => { if (busy) return; if (!ready) { notReady(); return; } wanted.current = 'describe'; setMessage(''); setBusy(true); run('export()'); };
  const requestAskModel = () => { if (busy) return; if (!ready) { notReady(); return; } wanted.current = 'ask-llm'; setMessage(''); setAnswer(''); setBusy(true); run('export()'); };

  const requestImprove = async () => {
    if (busy) return;
    if (!ready) { notReady(); return; }
    const instruction = cleanChangeRequest(change);
    if (!instruction) { setMessage('Say what you want the model to change first.'); return; }
    setMessage(''); setImproved(null); setImprovedSaved(false);
    if (!useAppStore.getState().activeImageModelId) { setMessage('Choose an image model in Models to improve your drawing.'); return; }
    let now: RepaintSupport;
    try { now = await repaintSupport(); } catch { now = { kind: 'absent' }; }
    setSupport(now);
    if (now.kind === 'ready') {
      improveSide.current = now.side;
      setBusy(true);
      run(`draftForModel(${now.side})`);
      return;
    }
    setBusy(true);
    wanted.current = 'improve';
    run('export()');
  };

  const useImproved = () => {
    if (!improved || busy) return;
    if (!ready) { notReady(); return; }
    const data = improved;
    setImproved(null); setImprovedSaved(false); setNote(''); setMessage('');
    run(`load(${JSON.stringify(data)})`);
  };
  const saveImproved = async () => {
    if (!improved || improvedSaved) return;
    try {
      await saveEditedPicture(improved, { width: improvedSize.width, height: improvedSize.height, note: cleanChangeRequest(change) || description || 'Improved drawing' });
      setImprovedSaved(true); setMessage('Saved to your gallery as a new picture.');
    } catch (e) { setMessage(errorText(e)); }
  };
  const addImageOnTop = async () => {
    if (busy) return;
    if (!ready) { notReady(); return; }
    setMessage('');
    try {
      const picked = await pickPicture('library');
      if (picked.error) { setMessage(picked.error); return; }
      if (!picked.asset?.uri) return;
      const data = await pictureAsDataUrl(picked.asset.uri);
      run(`addImage(${JSON.stringify(data)})`);
    } catch (e) { setMessage(errorText(e)); }
  };

  const chooseTool = (next: EditorTool) => { setTool(next); changeRun(`tool(${JSON.stringify(next)})`); };
  const chooseSelectSize = (next: number) => { setSelectSize(next); changeRun(`brush(${next})`); };
  const chooseDrawSize = (next: number) => { setDrawSize(next); changeRun(`paintBrush(${next})`); };
  const chooseColour = (value: string) => { setColour(value); changeRun(`colour(${JSON.stringify(value)})`); };
  const chooseShapeFill = (on: boolean) => { setShapeFill(on); changeRun(`shapeFill(${on})`); };
  const addEmoji = (emoji: string) => changeRun(`addEmoji(${JSON.stringify(emoji)})`);
  const selectTool: SelectTool | null = isSelectTool(tool) ? tool : null;
  const drawTool: DrawTool | null = isSelectTool(tool) ? null : tool;
  const layerNames = state.layers ?? [];
  const activeLayerIndex = state.activeLayer ?? 0;

  const canvas = (
    <View style={[styles.canvasColumn, wide.isWide && styles.canvasWide]}>
      <View style={[styles.canvas, { height: Math.max(260, height * (wide.isWide ? 0.7 : 0.45)) }]} pointerEvents={locked}>
        <WebView ref={web} originWhitelist={['*']} source={{ html }} javaScriptEnabled {...ISOLATED_PAGE_PROPS} onMessage={(e: { nativeEvent: { data: string } }) => onMessage(e.nativeEvent.data)} testID="photo-editor-canvas" />
      </View>
      <View style={styles.actions}>
        <Button title="Undo" variant="outline" size="small" onPress={() => run('undo()')} disabled={!state.canUndo || editingOff} testID="edit-undo" />
        <Button title="Redo" variant="outline" size="small" onPress={() => run('redo()')} disabled={!state.canRedo || editingOff} testID="edit-redo" />
        <Button title="Save to gallery" size="small" onPress={() => exportFor('save')} disabled={editingOff} testID="edit-save" />
        <Button title="Share" variant="outline" size="small" onPress={() => exportFor('share')} disabled={editingOff} testID="edit-share" />
      </View>
      {!!message && <Text style={styles.message} testID="edit-message">{message}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Photo editor" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} testID="photo-editor">
        <View style={styles.actions}>
          <Button title={hasPicture ? 'New drawing' : 'Start a drawing'} variant={hasPicture ? 'outline' : 'primary'} size="small" disabled={busy} onPress={startBlank} testID="draw-new" />
          <Button title={hasPicture ? 'Open another' : 'Open a photo'} variant="outline" size="small" disabled={busy} onPress={() => pick('library').catch(logIgnored('pick(library)'))} testID="edit-open" />
          <Button title="Take a photo" variant="outline" size="small" disabled={busy} onPress={() => pick('camera').catch(logIgnored('pick(camera)'))} testID="edit-camera" />
          <Button title="From your gallery" variant="outline" size="small" disabled={busy} onPress={() => navigation.navigate('Gallery')} testID="edit-from-gallery" />
        </View>
        {!hasPicture && <Text style={styles.hint} testID="edit-empty">Start a blank drawing, or open a photo. Draw with colours, fill in, erase, add layers and put pictures or emojis on top. Then ask the model to describe the drawing or improve it. Your original photo is never overwritten.</Text>}
        {!hasPicture && !!message && <Text style={styles.message}>{message}</Text>}
        {hasPicture && (
          <View style={wide.isWide ? styles.panes : styles.stack}>
            {canvas}
            <ToolColumn p={{
              wide: wide.isWide, busy, locked, selectTool, drawTool, selectSize, drawSize, colour, shapeFill,
              sticker: !!state.sticker, description, change, question, answer, improved, improvedSaved,
              hasImageModel: !!activeImageModelId, status, support, selected: state.selected,
              layerNames, activeLayerIndex, onChooseTool: chooseTool, onChooseColour: chooseColour,
              onChooseDrawSize: chooseDrawSize, onChooseSelectSize: chooseSelectSize, onShapeFill: chooseShapeFill,
              onQuestion: setQuestion, onAsk: requestAskModel,
              onAddImage: () => { addImageOnTop().catch(logIgnored('add image on top')); },
              onAddEmoji: addEmoji,
              onBigger: () => changeRun('resizeSticker(1.2)'),
              onSmaller: () => changeRun('resizeSticker(0.83)'),
              onRemoveSticker: () => changeRun('removeSticker()'),
              onAddLayer: () => changeRun('addLayer()'),
              onDeleteLayer: () => changeRun('deleteLayer()'),
              onSelectLayer: (index) => changeRun(`selectLayer(${index})`),
              onDescribe: requestDescribe, onChange: setChange,
              onImprove: () => { requestImprove().catch(logIgnored('request improve')); },
              onUseImproved: useImproved,
              onSaveImproved: () => { saveImproved().catch(logIgnored('save improved')); },
              onChooseImageModel: () => navigation.navigate('Main', { screen: 'ModelsTab', params: { initialTab: 'image' } }),
              onRepaint: startRepaint,
              onCancelRepaint: () => { imageGenerationService.cancelGeneration().catch(logIgnored('cancel repaint')); },
              runChange: changeRun,
            }} />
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
