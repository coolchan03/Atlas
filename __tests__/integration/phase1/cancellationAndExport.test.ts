/**
 * Phase 1 failure path: cancelling a video export during encoding stops the result.
 * A late successful native encode callback must not turn a cancelled export into a saved video.
 */
import { NativeModules, Platform } from 'react-native';

const synth = jest.fn();
const exportSlides = jest.fn();
const nativeCancel = jest.fn(() => Promise.resolve(true));

const slides = [
  { title: 'One', bullets: ['a'], narration: 'First slide.' },
  { title: 'Two', bullets: ['b'], narration: 'Second slide.' },
];

describe('video export cancellation', () => {
  beforeEach(() => {
    jest.resetModules();
    synth.mockReset().mockImplementation((_t: string, path: string) => Promise.resolve(path));
    exportSlides.mockReset();
    nativeCancel.mockClear();
    (NativeModules as Record<string, unknown>).AtlasTts = {
      setRate: jest.fn(() => Promise.resolve(true)),
      synthesizeToFile: synth,
      cancelSynthesis: jest.fn(() => Promise.resolve(true)),
      addListener: jest.fn(), removeListeners: jest.fn(),
    };
    (NativeModules as Record<string, unknown>).AtlasVideo = {
      exportSlides, cancel: nativeCancel, addListener: jest.fn(), removeListeners: jest.fn(),
    };
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(Platform, 'Version', { value: 34, configurable: true });
  });

  it('rejects a late successful encode callback after the person cancelled', async () => {
    let finishEncode: ((value: { uri: string; name: string }) => void) | null = null;
    exportSlides.mockImplementation(() => new Promise((resolve) => { finishEncode = resolve; }));
    const svc = require('../../../src/services/videoExport');
    const pending = svc.exportSlidesVideo('Title', slides, jest.fn());
    for (let attempt = 0; attempt < 100 && !finishEncode; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(typeof finishEncode).toBe('function');

    svc.cancelVideoExport();
    expect(nativeCancel).toHaveBeenCalled();
    finishEncode!({ uri: 'content://media/late', name: 'late.mp4' });

    await expect(pending).rejects.toBeInstanceOf(svc.VideoExportCancelled);
  });
});
