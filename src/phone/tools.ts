/**
 * The AI's tools for the phone itself, built on the app's existing native device module: how hot and how full it is, the flashlight, and
 * sharing a workspace file. They appear only where that module exists (the Android app, and the web build where it is implemented).
 * Files, calendar, reminders, message drafts and location already have their own chat tools and are not repeated here.
 */
import { NativeModules } from 'react-native';
import type { ToolSpec } from '../aitools/types';
import { workspaceDir } from '../atlasTools/deviceTools';

const device = (): Record<string, (...a: unknown[]) => Promise<unknown>> | undefined => (NativeModules.AtlasDevice as Record<string, (...a: unknown[]) => Promise<unknown>> | undefined);
const has = (method: string): boolean => typeof device()?.[method] === 'function';
const need = (method: string): (() => string | null) => () => (has(method) ? null : 'This device does not have that.');
const gb = (n: unknown): number | undefined => (typeof n === 'number' && n > 0 ? Math.round((n / 1e9) * 10) / 10 : undefined);

export const PHONE_TOOLS: ToolSpec[] = [
  { name: 'device_status', description: 'How the phone is doing: battery temperature, how hot the processor is running (thermal status) and the storage volumes with free space. Use it before a long job, or when the phone feels hot or slow.', tags: ['battery', 'temperature', 'hot', 'thermal', 'storage', 'free space', 'phone status', 'device health', 'overheating', 'disk space'],
    input: {}, output: 'Battery temperature, thermal status and storage volumes.', permissions: ['compute'], available: need('getThermalStatus'),
    run: async () => {
      const d = device()!;
      const [battery, thermal, volumes] = await Promise.all([d.getBatteryTemperature?.().catch(() => null), d.getThermalStatus?.().catch(() => null), d.storageVolumes?.().catch(() => null)]);
      return { battery, thermal, storage: Array.isArray(volumes) ? (volumes as Array<Record<string, unknown>>).map((v) => ({ name: v.name ?? v.path, totalGB: gb(v.total ?? v.totalBytes), freeGB: gb(v.free ?? v.freeBytes) })) : volumes };
    } },
  { name: 'device_torch', description: 'Turn the phone flashlight (torch) on or off. The person is asked first.', tags: ['flashlight', 'torch', 'light', 'turn on light'],
    input: { on: { type: 'boolean', description: 'true for on, false for off', required: true } }, output: 'Whether the torch is now on.', permissions: ['device'], confirm: true, available: need('setTorch'),
    run: async (a) => { await device()!.setTorch!(!!a.on); return { torch: !!a.on }; } },
  { name: 'device_share', description: 'Share a file from the Atlas workspace with another app (messages, mail, cloud). The person picks where it goes.', tags: ['share', 'send file', 'attach', 'export to app', 'share file'],
    input: { name: { type: 'string', description: 'File name in the workspace', required: true, maxLength: 200 }, title: { type: 'string', description: 'Title shown in the share sheet', maxLength: 80 } }, output: 'Whether the share sheet was opened.', permissions: ['files.read'], confirm: true, available: need('shareFile'),
    run: async (a) => {
      const file = String(a.name);
      if (/[\\/]|\.\./.test(file)) throw new Error('Give just the file name, as it appears in the workspace.');
      await device()!.shareFile!(`${(await workspaceDir()).replace(/\/+$/, '')}/${file}`, String(a.title ?? file));
      return { opened: true };
    } },
];
