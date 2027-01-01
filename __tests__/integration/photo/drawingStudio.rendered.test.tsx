/**
 * Drawing studio integration: a blank canvas with draw, fill, erase, layers, added pictures, emojis and
 * resizing works from the screen; the drawing can be described by the vision model and improved by the
 * image model (from the picture itself on Android/Windows, or from the description where the model cannot
 * repaint). Native boundaries (canvas page, files, picker, diffusion engine) are faked; the screen, the
 * drawing page bridge and the services run for real.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockPageScripts: string[] = [];
let mockSendFromPage: (body: object) => void = () => {};

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    mockSendFromPage = (body: object) => props.onMessage?.({ nativeEvent: { data: JSON.stringify(body) } });
    React.useImperativeHandle(ref, () => ({ injectJavaScript: (script: string) => { mockPageScripts.push(script); } }));
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

jest.mock('../../../src/services/pictureAsk', () => ({ askAboutPicture: jest.fn() }));

const PART = `data:image/png;base64,${Buffer.from('exported drawing').toString('base64')}`;
const MASK = `data:image/png;base64,${Buffer.from('white mask').toString('base64')}`;

const lastScript = (): string => mockPageScripts[mockPageScripts.length - 1] ?? '';

interface ScreenSetup {
  boundary: ReturnType<typeof installNativeBoundary>;
  rtl: ReturnType<typeof requireRTL>;
  React: typeof import('react');
  RNFS: any;
  picker: any;
  useAppStore: any;
  ask: jest.Mock;
  view: any;
}

/** Installs the native boundary, seeds the store and renders the photo editor. */
async function setup(options: { model?: 'none' | 'no-encoder' | 'encoder' } = {}): Promise<ScreenSetup> {
  const boundary = installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const RNFS = require('react-native-fs');
  const picker = require('react-native-image-picker');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { createONNXImageModel } = require('../../utils/factories');
  const ask = require('../../../src/services/pictureAsk').askAboutPicture as jest.Mock;
  const mode = options.model ?? 'none';
  if (mode === 'none') {
    useAppStore.setState({ downloadedImageModels: [], activeImageModelId: null, generatedImages: [] });
  } else {
    const modelDir = `${RNFS.DocumentDirectoryPath}/image_models/draw`;
    const files = ['unet.mnn', 'unet.mnn.weight', 'vae_decoder.mnn', 'vae_decoder.mnn.weight', 'clip_v2.mnn', 'clip_v2.mnn.weight', 'pos_emb.bin', 'token_emb.bin', 'tokenizer.json'];
    if (mode === 'encoder') files.push('vae_encoder.mnn', 'vae_encoder.mnn.weight');
    for (const file of files) boundary.fs!.seedFile(`${modelDir}/${file}`, 2048);
    const model = createONNXImageModel({ id: 'draw', name: 'Draw model', modelPath: modelDir });
    useAppStore.setState({ downloadedImageModels: [model], activeImageModelId: 'draw', generatedImages: [] });
  }
  const { PhotoEditorScreen } = require('../../../src/photo/PhotoEditorScreen');
  const view = rtl.render(React.createElement(PhotoEditorScreen));
  return { boundary, rtl, React, RNFS, picker, useAppStore, ask, view };
}

/** Presses New drawing, sends the page ready message, and reports a blank single-layer document. */
async function bootDrawing(s: ScreenSetup, state: Record<string, unknown> = {}): Promise<void> {
  await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-new')); });
  await s.rtl.waitFor(() => expect(s.view.getByTestId('photo-editor-canvas')).toBeTruthy());
  await s.rtl.act(async () => { mockSendFromPage({ type: 'ready' }); });
  expect(mockPageScripts.some((script) => script.includes('window.photo.newCanvas()'))).toBe(true);
  await s.rtl.act(async () => {
    mockSendFromPage({ type: 'state', selected: false, canUndo: false, canRedo: false, width: 1024, height: 1024, layers: ['Layer 1'], activeLayer: 0, sticker: false, ...state });
  });
}

beforeEach(() => {
  mockPageScripts.length = 0;
  mockSendFromPage = () => {};
});

describe('drawing studio', () => {
  it('starts a blank drawing and offers draw, fill, erase, colours, sizes, layers, pictures, emojis and resize controls', async () => {
    const s = await setup();
    expect(s.view.getByTestId('edit-empty').props.children).toMatch(/Start a blank drawing/);
    await bootDrawing(s);
    expect(s.ask).not.toHaveBeenCalled();
    expect(s.view.getByTestId('layer-row-0')).toBeTruthy();

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-tool-paintfill')); });
    expect(lastScript()).toBe('window.photo.tool("paintfill"); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-tool-eraser')); });
    expect(lastScript()).toBe('window.photo.tool("eraser"); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-tool-draw')); });
    expect(lastScript()).toBe('window.photo.tool("draw"); true;');

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-colour-blue')); });
    expect(lastScript()).toBe('window.photo.colour("#1e88e5"); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-size-28')); });
    expect(lastScript()).toBe('window.photo.paintBrush(28); true;');

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('layer-add')); });
    expect(lastScript()).toBe('window.photo.addLayer(); true;');
    await s.rtl.act(async () => {
      mockSendFromPage({ type: 'state', selected: false, canUndo: true, canRedo: true, width: 1024, height: 1024, layers: ['Layer 1', 'Layer 2'], activeLayer: 1, sticker: true });
    });
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('layer-delete')); });
    expect(lastScript()).toBe('window.photo.deleteLayer(); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('layer-row-0')); });
    expect(lastScript()).toBe('window.photo.selectLayer(0); true;');

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-emoji-0')); });
    expect(lastScript()).toContain('window.photo.addEmoji("😀")');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-sticker-bigger')); });
    expect(lastScript()).toBe('window.photo.resizeSticker(1.2); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-sticker-smaller')); });
    expect(lastScript()).toBe('window.photo.resizeSticker(0.83); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-sticker-remove')); });
    expect(lastScript()).toBe('window.photo.removeSticker(); true;');

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('edit-undo')); });
    expect(lastScript()).toBe('window.photo.undo(); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('edit-redo')); });
    expect(lastScript()).toBe('window.photo.redo(); true;');
  });

  it('offers shape tools with a filled-shape choice and sends the picture to the vision model with a question', async () => {
    const s = await setup();
    s.ask.mockResolvedValue('The house is level. Add a tree on the left.');
    await bootDrawing(s);

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-tool-rect')); });
    expect(lastScript()).toBe('window.photo.tool("rect"); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-shape-fill')); });
    expect(lastScript()).toBe('window.photo.shapeFill(true); true;');
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-tool-triangle')); });
    expect(lastScript()).toBe('window.photo.tool("triangle"); true;');

    await s.rtl.act(async () => { s.rtl.fireEvent.changeText(s.view.getByTestId('draw-question'), 'What should I add?'); });
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-ask-model')); });
    expect(lastScript()).toBe('window.photo.export(); true;');
    await s.rtl.act(async () => { mockSendFromPage({ type: 'export', dataUrl: PART }); });
    await s.rtl.waitFor(() => expect(s.view.getByTestId('draw-answer').props.children).toBe('The house is level. Add a tree on the left.'));
    expect(s.ask).toHaveBeenCalledTimes(1);
    const [pictureArg, promptArg, labelArg] = s.ask.mock.calls[0];
    expect(String(pictureArg.uri)).toMatch(/\/caches\/drawing-ask-\d+\.png$/);
    expect(promptArg).toContain("What should I add?");
    expect(String(labelArg)).toMatch(/Ask/i);
    expect(await s.RNFS.exists(String(pictureArg.uri))).toBe(false);
    // No image-making model is needed for this path.
    expect(s.boundary.diffusion.calls.generateImage).toHaveLength(0);
  });

  it('imports a picture on top of the drawing, describes the drawing with the vision model, and saves it to the gallery', async () => {
    const s = await setup();
    const picture = Buffer.from('tiny picture').toString('base64');
    await s.RNFS.writeFile('/caches/doodle.png', picture, 'base64');
    s.picker.launchImageLibrary.mockResolvedValue({ assets: [{ uri: 'file:///caches/doodle.png', type: 'image/png' }] });
    s.ask.mockResolvedValue('A blue house with a red roof and two windows.');
    await bootDrawing(s);

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-add-image')); });
    await s.rtl.waitFor(() => expect(mockPageScripts.some((script) => script.startsWith(`window.photo.addImage("data:image/png;base64,${picture}")`))).toBe(true));

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-describe')); });
    expect(lastScript()).toBe('window.photo.export(); true;');
    await s.rtl.act(async () => { mockSendFromPage({ type: 'export', dataUrl: PART }); });
    await s.rtl.waitFor(() => expect(s.view.getByTestId('draw-description').props.children).toBe('A blue house with a red roof and two windows.'));
    expect(s.ask).toHaveBeenCalledTimes(1);
    const [pictureArg, promptArg] = s.ask.mock.calls[0];
    expect(String(pictureArg.uri)).toMatch(/\/caches\/drawing-draft-\d+\.png$/);
    expect(pictureArg.mimeType).toBe('image/png');
    expect(promptArg).toMatch(/drawing or sketch/i);
    // The temporary draft file is removed after the model reads it.
    expect(await s.RNFS.exists(String(pictureArg.uri))).toBe(false);

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('edit-save')); });
    expect(lastScript()).toBe('window.photo.export(); true;');
    await s.rtl.act(async () => { mockSendFromPage({ type: 'export', dataUrl: PART }); });
    await s.rtl.waitFor(() => expect(s.view.getByText('Saved to your gallery as a new picture.')).toBeTruthy());
    const [saved] = s.useAppStore.getState().generatedImages;
    expect(saved).toMatchObject({ modelId: 'photo-editor', width: 1024, height: 1024, prompt: 'Edited picture' });
    expect(await s.RNFS.readFile(saved.imagePath, 'base64')).toBe(PART.split(',')[1]);
  });

  it('says plainly when the model cannot see pictures to describe the drawing', async () => {
    const s = await setup();
    s.ask.mockRejectedValue(new Error('The loaded model cannot see pictures. Pick a model that has a vision file (the eye icon in My models) and try again.'));
    await bootDrawing(s);
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-describe')); });
    await s.rtl.act(async () => { mockSendFromPage({ type: 'export', dataUrl: PART }); });
    await s.rtl.waitFor(() => expect(s.view.getByTestId('edit-message').props.children).toContain('cannot see pictures'));
    expect(s.view.queryByTestId('draw-description')).toBeNull();
  });

  it('asks for an image model before improving, showing where to choose one', async () => {
    const s = await setup();
    await bootDrawing(s);
    await s.rtl.act(async () => { s.rtl.fireEvent.changeText(s.view.getByTestId('draw-change'), 'add a smiling sun'); });
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-improve')); });
    await s.rtl.waitFor(() => expect(s.view.getByTestId('edit-message').props.children).toContain('Choose an image model in Models'));
    expect(s.view.getByTestId('draw-choose-model')).toBeTruthy();
    expect(mockPageScripts.some((script) => script.includes('window.photo.draftForModel('))).toBe(false);
    expect(s.boundary.diffusion.calls.generateImage).toHaveLength(0);
  });

  it('sends the whole draft drawing to the image model to improve it, then saves or uses the improved picture', async () => {
    const s = await setup({ model: 'encoder' });
    s.ask.mockResolvedValue('A simple house.');
    await bootDrawing(s);
    s.useAppStore.getState().updateSettings({ imageBackendMode: 'cpu', imageUseOpenCL: false });
    await s.rtl.act(async () => { s.rtl.fireEvent.changeText(s.view.getByTestId('draw-change'), 'add a smiling sun in the corner'); });
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-improve')); });
    await s.rtl.waitFor(() => expect(mockPageScripts.some((script) => script.includes('window.photo.draftForModel(512)'))).toBe(true));
    expect(lastScript()).toBe('window.photo.draftForModel(512); true;');

    await s.rtl.act(async () => { mockSendFromPage({ type: 'draft-edit', image: PART, mask: MASK }); });
    await s.rtl.waitFor(() => expect(s.boundary.diffusion.calls.generateImage).toHaveLength(1), { timeout: 8000 });
    const sent = s.boundary.diffusion.calls.generateImage[0];
    expect(sent).toMatchObject({ width: 512, height: 512, strength: 0.7 });
    expect(String(sent.prompt)).toContain('add a smiling sun in the corner');
    expect(String(sent.prompt)).toMatch(/Improve this drawing/);
    expect(String(sent.initImage)).toMatch(/photo-repaint-\d+-picture\.png$/);
    expect(String(sent.maskImage)).toMatch(/photo-repaint-\d+-mask\.png$/);
    expect(await s.RNFS.exists(String(sent.initImage))).toBe(false);

    await s.rtl.waitFor(() => expect(s.view.getByTestId('draw-improved')).toBeTruthy());
    expect(s.view.queryByTestId('draw-improved-saved')).toBeNull();
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-save-improved')); });
    await s.rtl.waitFor(() => expect(s.view.getByText('Saved to your gallery as a new picture.')).toBeTruthy());
    const [saved] = s.useAppStore.getState().generatedImages;
    expect(saved).toMatchObject({ modelId: 'photo-editor', width: 512, height: 512, prompt: 'add a smiling sun in the corner' });

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-use-improved')); });
    expect(lastScript()).toContain('window.photo.load("data:image/png;base64,');
    expect(s.view.queryByTestId('draw-improved')).toBeNull();
  });

  it('improves from the vision description when the image model has no picture encoder', async () => {
    const s = await setup({ model: 'no-encoder' });
    s.ask.mockResolvedValue('A yellow cat sitting on a blue chair.');
    await bootDrawing(s);
    s.useAppStore.getState().updateSettings({ imageBackendMode: 'cpu', imageUseOpenCL: false });
    await s.rtl.act(async () => { s.rtl.fireEvent.changeText(s.view.getByTestId('draw-change'), 'turn it into a watercolour painting'); });
    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-improve')); });
    await s.rtl.waitFor(() => expect(lastScript()).toBe('window.photo.export(); true;'), { timeout: 8000 });
    await s.rtl.act(async () => { mockSendFromPage({ type: 'export', dataUrl: PART }); });
    await s.rtl.waitFor(() => expect(s.boundary.diffusion.calls.generateImage).toHaveLength(1), { timeout: 15000 });
    const sent = s.boundary.diffusion.calls.generateImage[0];
    expect(String(sent.prompt)).toContain('A yellow cat sitting on a blue chair.');
    expect(String(sent.prompt)).toContain('turn it into a watercolour painting');
    expect(s.ask).toHaveBeenCalledTimes(1);
    await s.rtl.waitFor(() => expect(s.view.getByTestId('draw-improved')).toBeTruthy());
    expect(s.view.getByText('The improved picture was saved to your gallery.')).toBeTruthy();
    expect(s.view.getByTestId('draw-improved-saved')).toBeTruthy();
    expect(s.useAppStore.getState().generatedImages).toHaveLength(1);
    // It was already saved to the gallery by the image service, so the save button is disabled.
    expect(s.view.getByTestId('draw-save-improved').props.accessibilityState.disabled).toBe(true);

    await s.rtl.act(async () => { s.rtl.fireEvent.press(s.view.getByTestId('draw-use-improved')); });
    expect(lastScript()).toContain('window.photo.load("data:image/png;base64,');
  });
});
