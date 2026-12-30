/**
 * The app itself, as tools for the model: open any screen by name, and read what the person saved on a screen. Screens this
 * version does not have are never offered. Reading asks the person first (toolPolicy) and leaves out locked projects. The specs are in
 * appToolSpecs.ts, which imports nothing.
 */
import { isScreenShown } from '../platform/featureSupport';
import { listDestinations, listSettings, searchEverything } from '../search/searchIndex';
import { navigationRef } from '../utils/navigationRef';

/**
 * How saved records are reached. screenRecords.ts hands this over when it loads (every screen header loads it). It reaches the
 * app's stores, which reach the tool handlers, so importing it here would go in a circle.
 */
export interface RecordsReader {
  routes(): string[];
  keeps(route: string): boolean;
  read(route: string, projectId?: string): Promise<string>;
}

let records: RecordsReader | null = null;
export const provideRecords = (reader: RecordsReader): void => { records = reader; };

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

interface Screen { route: string; title: string; params?: object }

/** The screen a name means, when it names exactly one. */
function exact(name: string): Screen | undefined {
  const wanted = plain(name);
  if (!wanted) return undefined;
  const all = listDestinations();
  const found = all.find((d) => plain(d.title) === wanted) ?? all.find((d) => plain(d.route) === wanted && !d.params) ?? all.find((d) => plain(d.route) === wanted);
  if (found) return found;
  const setting = listSettings().find((s) => plain(s.label) === wanted);
  if (setting) return { route: setting.route, params: setting.params, title: setting.label };
  const route = records?.routes().find((r) => plain(r) === wanted && isScreenShown(r));
  return route ? { route, title: route } : undefined;
}

const close = (name: string): Screen[] => searchEverything(name, { conversations: [], projects: [], models: [] }, 6).filter((h) => h.kind === 'screen' || h.kind === 'setting');

export function openScreen(args: Record<string, unknown>): string {
  const name = String(args.name ?? '').trim();
  const near = exact(name) ? [] : close(name);
  const screen = exact(name) ?? (near.length === 1 ? near[0] : undefined);
  if (!screen) {
    return near.length
      ? `No screen is called "${name}". The closest are: ${near.map((s) => s.title).join('; ')}. Call open_screen again with one of these names.`
      : `No screen in this version matches "${name}".`;
  }
  if (!navigationRef.isReady()) return 'The app is not on screen, so nothing was opened.';
  (navigationRef as { navigate: (name: string, params?: object) => void }).navigate(screen.route, screen.params);
  return `Opened ${screen.title}.`;
}

/** The screens that keep records, by the names the person sees. */
const withRecords = (reader: RecordsReader): string => reader.routes().filter((r) => isScreenShown(r))
  .map((route) => listDestinations().find((d) => d.route === route && !d.params)?.title ?? route).join('; ');

export async function readScreenRecords(args: Record<string, unknown>, projectId?: string): Promise<string> {
  const name = String(args.screen ?? '').trim();
  const reader = records;
  if (!reader) return 'Saved records cannot be read yet. Open any screen of the app once, then ask again.';
  // A near miss is only taken when the screen's name holds the words asked for: private records must be the ones meant.
  const screen = exact(name) ?? close(name).find((s) => reader.keeps(s.route) && plain(s.title).includes(plain(name)));
  if (!screen || !reader.keeps(screen.route)) return `"${name}" keeps no saved records. These screens do: ${withRecords(reader)}.`;
  const text = await reader.read(screen.route, projectId);
  return text ? `Saved on ${screen.title}:\n${text}` : `Nothing is saved on ${screen.title} yet.`;
}
