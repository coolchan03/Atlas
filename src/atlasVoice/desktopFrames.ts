/**
 * Frames for a video call in the Windows app, where there is no native camera bridge. The person picks what Atlas sees:
 * their webcam, or their screen. A frame is taken only when an answer needs one (or for the small preview), saved to the
 * cache, used once and deleted, like the phone's camera frames. Nothing is kept in the chat.
 */
import RNFS from 'react-native-fs';
import { callDesktop, desktopExtrasAvailable } from '../windowsHost/host';
import type { CameraFrame } from './liveCameraContext';

export type DesktopSource = 'camera' | 'screen';

type Media = { getUserMedia?: (c: unknown) => Promise<any> };
const media = (): Media | undefined => (globalThis as { navigator?: { mediaDevices?: Media } }).navigator?.mediaDevices;
const FRAMES = `${RNFS.CachesDirectoryPath}/live-frames`;

let source: DesktopSource = 'camera';
let stream: { getTracks: () => Array<{ stop: () => void }> } | null = null;
let video: any = null;
let cameraError = '';
let preview = '';
let displayId: string | number | null = null;

export interface DesktopDisplay {
  id: string | number; label: string; primary: boolean;
  boundsDip: { x: number; y: number; w: number; h: number }; physical: { x: number; y: number; w: number; h: number };
  origin: { x: number; y: number }; scaleFactor: number; dpi: number;
}

/** The Windows app can show the screen; a webcam also needs the browser camera API. */
export const desktopFramesAvailable = (): boolean => desktopExtrasAvailable();
export const desktopCameraPresent = (): boolean => typeof media()?.getUserMedia === 'function';
export const desktopSource = (): DesktopSource => source;
export const latestPreview = (): string => preview;
export const desktopDisplayId = (): string | number | null => displayId;

/** Lists displays so the call window can show a picker with labels and previews. Empty off Windows or on error. */
export async function listDesktopDisplays(): Promise<DesktopDisplay[]> {
  try {
    const list = await callDesktop<DesktopDisplay[]>('screen:displays', {});
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

/** Chooses which display to share. The host approval names this display id and fails closed if it disconnects. */
export function setDesktopDisplayId(next: string | number | null): void {
  displayId = next;
  preview = '';
}

export function stopDesktopFrames(): void {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video = null;
  preview = '';
}

/** Switches what Atlas sees. The webcam asks Windows for permission the first time. */
export async function startDesktopFrames(next: DesktopSource): Promise<void> {
  stopDesktopFrames();
  source = next;
  cameraError = '';
  if (next === 'screen') return;
  const md = media();
  if (!md?.getUserMedia) { cameraError = 'No camera was found.'; return; }
  try {
    stream = await md.getUserMedia({ video: { width: { ideal: 1280 } }, audio: false });
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
  } catch (e) {
    stopDesktopFrames();
    cameraError = /denied|permission/i.test(String((e as Error)?.message ?? e)) ? 'Camera permission was not granted.' : 'The camera could not be started.';
  }
}

function cameraDataUrl(width: number): string | null {
  if (!video || video.readyState < 2 || !video.videoWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((video.videoHeight / video.videoWidth) * width);
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** The status line the call window shows, in the same words the phone's camera uses for ready. */
export async function desktopFrameStatus(): Promise<string> {
  if (source === 'screen') return 'ready';
  if (cameraError) return cameraError;
  if (!stream) return 'starting';
  return video?.readyState >= 2 ? 'ready' : 'starting';
}

/** Refreshes the small preview without saving a file. */
export async function refreshPreview(): Promise<string> {
  if (source === 'screen') {
    const req = { previewOnly: true, ...(displayId !== null ? { displayId } : {}) };
    const r = await callDesktop<{ preview?: string } | null>('screen:frame', req).catch(() => null);
    preview = r?.preview ?? preview;
  } else {
    preview = cameraDataUrl(480) ?? preview;
  }
  return preview;
}

/** One frame for the model, saved to the cache. */
export async function captureDesktopFrame(): Promise<CameraFrame | null> {
  if (source === 'screen') {
    const req = displayId !== null ? { displayId } : {};
    const r = await callDesktop<{ path?: string; preview?: string } | null>('screen:frame', req).catch(() => null);
    if (!r?.path) return null;
    if (r.preview) preview = r.preview;
    return { uri: `file://${r.path}`, ageMs: 0 };
  }
  const data = cameraDataUrl(1280);
  if (!data) return null;
  const path = `${FRAMES}/camera-${Date.now()}.jpg`;
  await RNFS.mkdir(FRAMES).catch(() => undefined);
  await RNFS.writeFile(path, data.slice(data.indexOf(',') + 1), 'base64');
  return { uri: `file://${path}`, ageMs: 0 };
}

export async function releaseDesktopFrame(uri: string): Promise<boolean> {
  const path = uri.replace(/^file:\/\//, '');
  if (!path.includes('/live-frames/')) return false; // only frames this file made
  await RNFS.unlink(path).catch(() => undefined);
  return true;
}
