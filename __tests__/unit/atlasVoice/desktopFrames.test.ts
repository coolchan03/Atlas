import RNFS from 'react-native-fs';
import { captureDesktopFrame, desktopFrameStatus, refreshPreview, releaseDesktopFrame, startDesktopFrames, stopDesktopFrames } from '../../../src/atlasVoice/desktopFrames';

const ext = jest.fn();
beforeEach(() => { ext.mockReset(); (globalThis as any).atlasHost = { ext }; });
afterEach(() => { stopDesktopFrames(); delete (globalThis as any).atlasHost; });

describe('Windows video call frames', () => {
  it('shows the screen: a preview without a file, then a frame for the model', async () => {
    await startDesktopFrames('screen');
    expect(await desktopFrameStatus()).toBe('ready');
    ext.mockResolvedValueOnce({ preview: 'data:image/png;base64,P' });
    expect(await refreshPreview()).toBe('data:image/png;base64,P');
    expect(ext).toHaveBeenLastCalledWith('screen:frame', { previewOnly: true });
    ext.mockResolvedValueOnce({ path: '/atlas/cache/live-frames/screen-1.jpg', preview: 'data:image/png;base64,Q' });
    expect(await captureDesktopFrame()).toEqual({ uri: 'file:///atlas/cache/live-frames/screen-1.jpg', ageMs: 0 });
  });

  it('says so when there is no camera to start', async () => {
    await startDesktopFrames('camera');
    expect(await desktopFrameStatus()).toBe('No camera was found.');
    expect(await captureDesktopFrame()).toBeNull();
  });

  it('deletes only frames it made', async () => {
    const unlink = jest.spyOn(RNFS, 'unlink').mockResolvedValue(undefined as any);
    expect(await releaseDesktopFrame('file:///atlas/cache/live-frames/screen-1.jpg')).toBe(true);
    expect(unlink).toHaveBeenCalledWith('/atlas/cache/live-frames/screen-1.jpg');
    expect(await releaseDesktopFrame('file:///atlas/files/report.pdf')).toBe(false);
    expect(unlink).toHaveBeenCalledTimes(1);
  });
});
