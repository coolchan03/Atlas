/**
 * Photo editor: open a picture, ask for one selected part to change, and save the result. The device boundary is faked:
 * the drawing page (a browser canvas), the picture picker, the files and the native image engine.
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

const PICTURE = Buffer.from('a picture').toString('base64');
const PART = `data:image/png;base64,${Buffer.from('the part').toString('base64')}`;
const MASK = `data:image/png;base64,${Buffer.from('the mask').toString('base64')}`;

it('repaints only through the selection the page sends, refuses undressing, and saves a new gallery picture', async () => {
  const boundary = installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const RNFS = require('react-native-fs');
  const picker = require('react-native-image-picker');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { createONNXImageModel } = require('../../utils/factories');
  const modelDir = `${RNFS.DocumentDirectoryPath}/image_models/paint`;
  for (const file of ['unet.mnn', 'unet.mnn.weight', 'vae_encoder.mnn', 'vae_encoder.mnn.weight', 'vae_decoder.mnn', 'vae_decoder.mnn.weight', 'clip_v2.mnn', 'clip_v2.mnn.weight', 'pos_emb.bin', 'token_emb.bin', 'tokenizer.json']) boundary.fs!.seedFile(`${modelDir}/${file}`, 2048);
  await RNFS.writeFile('/caches/holiday.png', PICTURE, 'base64');
  picker.launchImageLibrary.mockResolvedValue({ assets: [{ uri: 'file:///caches/holiday.png', type: 'image/png' }] });
  const model = createONNXImageModel({ id: 'paint', name: 'Paint model', modelPath: modelDir });
  useAppStore.setState({ downloadedImageModels: [model], activeImageModelId: 'paint', generatedImages: [] });

  const { PhotoEditorScreen } = require('../../../src/photo/PhotoEditorScreen');
  const view = rtl.render(React.createElement(PhotoEditorScreen));

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('edit-open')); });
  await rtl.waitFor(() => expect(view.getByTestId('photo-editor-canvas')).toBeTruthy());
  await rtl.act(async () => { mockSendFromPage({ type: 'ready' }); });
  expect(mockPageScripts.some((s) => s.startsWith(`window.photo.load("data:image/png;base64,${PICTURE}")`))).toBe(true);
  await rtl.waitFor(() => expect(view.getByText(/Uses Paint model/)).toBeTruthy());

  await rtl.act(async () => { mockSendFromPage({ type: 'state', selected: true, canUndo: false, canRedo: false, width: 800, height: 600 }); });
  // Set once the saved settings have loaded: the test machine has no GPU, so the engine is set to the CPU.
  useAppStore.getState().updateSettings({ imageBackendMode: 'cpu', imageUseOpenCL: false });
  rtl.fireEvent.changeText(view.getByTestId('edit-words'), 'a red brick wall');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('edit-repaint')); });
  expect(mockPageScripts.at(-1)).toContain('window.photo.repaint(512)');
  // Until the repainted part is back, the picture and the selection cannot be changed under it.
  const before = mockPageScripts.length;
  rtl.fireEvent.press(view.getByTestId('edit-rotate'));
  rtl.fireEvent.press(view.getByTestId('edit-select-all'));
  rtl.fireEvent.press(view.getByTestId('edit-open'));
  expect(mockPageScripts).toHaveLength(before);

  await rtl.act(async () => { mockSendFromPage({ type: 'repaint', image: PART, mask: MASK }); });
  await rtl.waitFor(() => expect(mockPageScripts.at(-1)).toContain('window.photo.applyRepaint("data:image/png;base64,'), { timeout: 8000 });
  const sent = boundary.diffusion.calls.generateImage[0];
  expect(sent).toMatchObject({ prompt: expect.stringContaining('a red brick wall'), width: 512, height: 512, strength: 0.75 });
  expect(String(sent.initImage)).toMatch(/photo-repaint-\d+-picture\.png$/);
  expect(String(sent.maskImage)).toMatch(/photo-repaint-\d+-mask\.png$/);
  // The repainted square is only a part of the picture, so it is not a gallery entry, and the temporary files are gone.
  expect(useAppStore.getState().generatedImages).toHaveLength(0);
  expect(await RNFS.exists(String(sent.initImage))).toBe(false);

  rtl.fireEvent.changeText(view.getByTestId('edit-words'), 'the same person, naked');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('edit-repaint')); });
  await rtl.act(async () => { mockSendFromPage({ type: 'repaint', image: PART, mask: MASK }); });
  await rtl.waitFor(() => expect(view.getByTestId('edit-message').props.children).toContain('does not undress'));
  expect(boundary.diffusion.calls.generateImage).toHaveLength(1);

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('edit-save')); });
  expect(mockPageScripts.at(-1)).toContain('window.photo.export()');
  await rtl.act(async () => { mockSendFromPage({ type: 'export', dataUrl: PART }); });
  await rtl.waitFor(() => expect(view.getByText('Saved to your gallery as a new picture.')).toBeTruthy());
  const [saved] = useAppStore.getState().generatedImages;
  expect(saved).toMatchObject({ modelId: 'photo-editor', width: 800, height: 600, prompt: 'a red brick wall' });
  expect(await RNFS.readFile(saved.imagePath, 'base64')).toBe(PART.split(',')[1]);
  expect(await RNFS.readFile('/caches/holiday.png', 'base64')).toBe(PICTURE);
});
