import RNFS from 'react-native-fs';
import { captureDesktopFrame, desktopDisplayId, desktopFrameStatus, listDesktopDisplays, refreshPreview, releaseDesktopFrame, setDesktopDisplayId, startDesktopFrames, stopDesktopFrames } from '../../../src/atlasVoice/desktopFrames';

const ext = jest.fn();
beforeEach(() => { ext.mockReset(); (globalThis as any).atlasHost = { ext }; });
afterEach(() => { stopDesktopFrames(); setDesktopDisplayId(null); delete (globalThis as any).atlasHost; });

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

  it('lists displays and sends the chosen display id with preview and frame requests (F09)', async () => {
    await startDesktopFrames('screen');
    ext.mockResolvedValueOnce([
      { id: 1, label: 'Display 1', primary: true, boundsDip: { x: 0, y: 0, w: 1920, h: 1080 }, physical: { x: 0, y: 0, w: 1920, h: 1080 }, origin: { x: 0, y: 0 }, scaleFactor: 1, dpi: 96 },
      { id: 2, label: 'Display 2', primary: false, boundsDip: { x: -1920, y: 0, w: 1536, h: 864 }, physical: { x: -1920, y: 0, w: 1536, h: 864 }, origin: { x: -1920, y: 0 }, scaleFactor: 1, dpi: 96 },
    ]);
    expect(await listDesktopDisplays()).toHaveLength(2);
    expect(ext).toHaveBeenLastCalledWith('screen:displays', {});
    setDesktopDisplayId(2);
    expect(desktopDisplayId()).toBe(2);
    ext.mockResolvedValueOnce({ preview: 'data:image/png;base64,P' });
    expect(await refreshPreview()).toBe('data:image/png;base64,P');
    expect(ext).toHaveBeenLastCalledWith('screen:frame', { previewOnly: true, displayId: 2 });
    ext.mockResolvedValueOnce({ path: '/atlas/cache/live-frames/screen-2.jpg' });
    expect(await captureDesktopFrame()).toEqual({ uri: 'file:///atlas/cache/live-frames/screen-2.jpg', ageMs: 0 });
    expect(ext).toHaveBeenLastCalledWith('screen:frame', { displayId: 2 });
    setDesktopDisplayId(null);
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
