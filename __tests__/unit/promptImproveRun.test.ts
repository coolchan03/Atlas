import { hasReadyTextModel, prepareImproveModel } from '../../src/components/promptImprove/runImprove';
import { ensureTextModel } from '../../src/atlasTools/models';
import * as engines from '../../src/services/engines';

jest.mock('../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn() }));
jest.mock('../../src/services/engines', () => ({
  isRemoteTextModelActive: jest.fn(),
  isAnyTextModelLoaded: jest.fn(),
}));

const mockEnsure = ensureTextModel as jest.Mock;
const mockRemote = engines.isRemoteTextModelActive as jest.Mock;
const mockLocalLoaded = engines.isAnyTextModelLoaded as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockEnsure.mockResolvedValue(undefined);
});

describe('prepareImproveModel', () => {
  it('uses an active remote model without loading a local model, even when local models are downloaded', async () => {
    mockRemote.mockReturnValue(true);
    mockLocalLoaded.mockReturnValue(false);
    expect(hasReadyTextModel()).toBe(true);
    await prepareImproveModel(jest.fn());
    expect(mockEnsure).not.toHaveBeenCalled();
  });

  it('uses a local model that is already loaded without reloading another one', async () => {
    mockRemote.mockReturnValue(false);
    mockLocalLoaded.mockReturnValue(true);
    expect(hasReadyTextModel()).toBe(true);
    await prepareImproveModel(jest.fn());
    expect(mockEnsure).not.toHaveBeenCalled();
  });

  it('loads a text model only when neither a remote nor a local model is ready', async () => {
    mockRemote.mockReturnValue(false);
    mockLocalLoaded.mockReturnValue(false);
    const onStatus = jest.fn();
    expect(hasReadyTextModel()).toBe(false);
    await prepareImproveModel(onStatus);
    expect(mockEnsure).toHaveBeenCalledWith(null, onStatus);
  });
});
