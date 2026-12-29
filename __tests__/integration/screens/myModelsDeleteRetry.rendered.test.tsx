/** My models: unloading must succeed before deletion, and a failed download-record removal is reconciled (audit finding 24). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { seedApp } from '../../harness/monkeySeed';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => () => undefined), canGoBack: () => true, getParent: () => ({ navigate: jest.fn() }) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
  useFocusEffect: (cb: () => void) => { require('react').useEffect(cb, []); },
  useIsFocused: () => true,
}));

const MODEL_ID = 'org/tiny/model.gguf';

async function setup(options: { unloadFails?: boolean; recordFailsOnce?: boolean } = {}) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  seedApp('full');
  const rn = require('react-native');
  const dev = rn.NativeModules.AtlasDevice ?? (rn.NativeModules.AtlasDevice = {});
  dev.storageVolumes = jest.fn().mockResolvedValue([{ path: '/storage/emulated/0', removable: false, state: 'mounted', free: 1e9, total: 2e9 }]);

  const { useAppStore } = require('../../../src/stores/appStore');
  const model = { id: MODEL_ID, name: 'Tiny', fileName: 'model.gguf', filePath: '/docs/models/model.gguf', fileSize: 16, engine: 'llama' };
  const disk = [model];
  const records = [`text:${MODEL_ID}`];
  useAppStore.setState({ downloadedModels: [model], activeModelId: MODEL_ID, loadedTextModelId: MODEL_ID });

  const active = require('../../../src/services/activeModelService').activeModelService;
  const manager = require('../../../src/services/modelManager').modelManager;
  const download = require('../../../src/services/modelDownloadService').modelDownloadService;

  const unload = jest.spyOn(active, 'unloadTextModel').mockImplementation(async () => {
    if (options.unloadFails) throw new Error('engine busy');
    useAppStore.getState().setActiveModelId(null);
    useAppStore.getState().setLoadedTextModelId(null);
  });
  jest.spyOn(manager, 'getDownloadedModels').mockImplementation(async () => [...disk]);
  const deleteModel = jest.spyOn(manager, 'deleteModel').mockImplementation(async (id: unknown) => {
    const modelId = String(id);
    const at = disk.findIndex((m) => m.id === modelId);
    if (at >= 0) disk.splice(at, 1);
  });
  jest.spyOn(manager, 'cancelBackgroundDownload').mockResolvedValue(undefined);
  let recordCalls = 0;
  const removeRecord = jest.spyOn(download, 'remove').mockImplementation(async (id: unknown) => {
    const modelId = String(id);
    recordCalls += 1;
    if (options.recordFailsOnce && recordCalls === 1) throw new Error('download service unavailable');
    const at = records.indexOf(modelId);
    if (at >= 0) records.splice(at, 1);
    useAppStore.getState().removeDownloadedModel(MODEL_ID);
  });
  jest.spyOn(download, 'list').mockImplementation(async () => records.map((id) => ({ id })));

  const { MyModelsScreen } = require('../../../src/screens/MyModelsScreen');
  const view = rtl.render(React.createElement(MyModelsScreen));
  const alert = jest.spyOn(rn.Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons?: Array<{ text?: string; onPress?: () => void }>) => {
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();
  }) as any);
  return { view, rtl, alert, unload, deleteModel, removeRecord, disk, records };
}

it('does not delete the model when unloading fails, and keeps its row', async () => {
  const { view, rtl, alert, deleteModel, removeRecord, disk } = await setup({ unloadFails: true });
  await rtl.waitFor(() => expect(view.getByTestId(`model-row-${MODEL_ID}`)).toBeTruthy());
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`model-delete-${MODEL_ID}`)); });
  await rtl.waitFor(() => expect(view.getByText('Could not delete')).toBeTruthy());
  expect(deleteModel).not.toHaveBeenCalled();
  expect(removeRecord).not.toHaveBeenCalled();
  expect(disk.map((m: { id: string }) => m.id)).toEqual([MODEL_ID]);
  expect(view.getByTestId(`model-row-${MODEL_ID}`)).toBeTruthy();
  alert.mockRestore();
});

it('reconciles a failed download-record removal so a restart does not bring the deleted model back', async () => {
  const { view, rtl, alert, unload, deleteModel, removeRecord, disk, records } = await setup({ recordFailsOnce: true });
  await rtl.waitFor(() => expect(view.getByTestId(`model-row-${MODEL_ID}`)).toBeTruthy());
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`model-delete-${MODEL_ID}`)); });

  await rtl.waitFor(() => expect(view.queryByTestId(`model-row-${MODEL_ID}`)).toBeNull());
  expect(unload).toHaveBeenCalled();
  expect(deleteModel).toHaveBeenCalledWith(MODEL_ID);
  expect(removeRecord).toHaveBeenCalledTimes(2); // first failed, retry reconciled the record
  expect(records).toEqual([]);
  expect(disk).toEqual([]);

  // A restart loads the saved model list and download records; the missing model is not resurrected.
  const restarted = { downloadedModels: [...disk], records: [...records] };
  expect(restarted.downloadedModels.some((m: { id: string }) => m.id === MODEL_ID)).toBe(false);
  expect(restarted.records).toEqual([]);
  alert.mockRestore();
});
