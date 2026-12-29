/**
 * Storage group metadata: which items are re-downloadable, which are in use right now and must stay out of
 * Free up space, and which are personal files (recordings, cloned voice samples) that quick cleanup never touches.
 */
const mockState = {
  downloadedModels: [
    { id: 'm1', name: 'Active model', fileSize: 1000, quantization: 'Q4' },
    { id: 'm2', name: 'Spare model', fileSize: 2000, quantization: 'Q4' },
  ],
  loadedTextModelId: null as string | null,
  activeModelId: 'm1' as string | null,
  downloadedImageModels: [
    { id: 'i1', name: 'Active image', size: 3000, style: 'photo' },
    { id: 'i2', name: 'Spare image', size: 4000, style: 'photo' },
  ],
  activeImageModelId: 'i1' as string | null,
};
const mockDeleteModel = jest.fn(async (_id: string) => undefined);
const mockDeleteImageModel = jest.fn(async (_id: string) => undefined);

jest.mock('../../../src/stores/appStore', () => ({ useAppStore: { getState: () => mockState } }));
jest.mock('../../../src/services', () => ({
  modelManager: {
    deleteModel: (id: string) => mockDeleteModel(id),
    deleteImageModel: (id: string) => mockDeleteImageModel(id),
  },
}));
jest.mock('../../../src/atlasVoice/neural', () => ({
  useNeuralVoices: { getState: () => ({ installed: { v1: 100, v2: 200, v3: 300 } }) },
  deleteVoice: jest.fn(async () => undefined),
  voiceCatalog: (installed: Record<string, number>) => Object.keys(installed).map((id) => ({ id, name: id.toUpperCase() })),
}));
jest.mock('../../../src/atlasVoice/store', () => ({
  useAtlasVoiceStore: { getState: () => ({ neuralVoice: 'v1', readVoiceId: '', podcastVoices: ['v2'], podcastExtraVoices: [] }) },
}));
jest.mock('../../../src/atlasVoice/profiles', () => ({
  useVoiceProfiles: { getState: () => ({ profiles: [{ voiceId: 'v2' }] }) },
}));
jest.mock('../../../src/atlasVoice/cloneStore', () => ({
  useCloneReferences: { getState: () => ({ references: [{ id: 'ref1', name: 'Mom', seconds: 5 }] }) },
  deleteCloneReference: jest.fn(async () => undefined),
}));
jest.mock('../../../src/atlasMaps/maps', () => ({
  installedMaps: async () => [{ path: '/maps/area.map', name: 'Area', size: 900 }],
  deleteMap: jest.fn(async () => undefined),
}));
jest.mock('../../../src/atlasRecorder/store', () => ({
  useRecordings: { getState: () => ({ recordings: [{ id: 'rec1', title: 'Meeting', audioPath: '/rec/meeting.wav', durationSec: 3 }] }) },
}));
jest.mock('../../../src/atlasRecorder/recorderService', () => ({
  recorderService: { remove: jest.fn(async () => undefined) },
}));
jest.mock('react-native-fs', () => ({ stat: jest.fn(async () => ({ size: 500 })) }));

import { loadStorageGroups } from '../../../src/storage/storageGroups';

const itemOf = (groups: Awaited<ReturnType<typeof loadStorageGroups>>, groupId: string, id: string) =>
  groups.find((g) => g.id === groupId)?.items.find((i) => i.id === id);

describe('storage groups safety metadata', () => {
  it('marks models and voices in use and keeps personal files out of quick cleanup', async () => {
    const groups = await loadStorageGroups();

    expect(itemOf(groups, 'models', 'm1')).toMatchObject({ category: 'redownloadable', inUse: true });
    expect(itemOf(groups, 'models', 'm2')).toMatchObject({ category: 'redownloadable', inUse: false });
    expect(itemOf(groups, 'image-models', 'i1')).toMatchObject({ category: 'redownloadable', inUse: true });
    expect(itemOf(groups, 'image-models', 'i2')).toMatchObject({ category: 'redownloadable', inUse: false });

    // The current voice (v1) and one used by a podcast host or saved profile (v2) stay; only v3 is spare.
    expect(itemOf(groups, 'voices', 'v1')).toMatchObject({ category: 'redownloadable', inUse: true });
    expect(itemOf(groups, 'voices', 'v2')).toMatchObject({ category: 'redownloadable', inUse: true });
    expect(itemOf(groups, 'voices', 'v3')).toMatchObject({ category: 'redownloadable', inUse: false });

    expect(itemOf(groups, 'maps', '/maps/area.map')).toMatchObject({ category: 'redownloadable' });
    expect(itemOf(groups, 'maps', '/maps/area.map')?.inUse).toBeFalsy();
    expect(itemOf(groups, 'voice-samples', 'ref1')).toMatchObject({ category: 'personal' });
    expect(itemOf(groups, 'recordings', 'rec1')).toMatchObject({ category: 'personal' });
  });

  it('treats a loaded text model as in use even when the selection points elsewhere', async () => {
    mockState.activeModelId = null;
    mockState.loadedTextModelId = 'm2';
    const groups = await loadStorageGroups();
    expect(itemOf(groups, 'models', 'm2')).toMatchObject({ inUse: true });
    mockState.activeModelId = 'm1';
    mockState.loadedTextModelId = null;
  });
});
