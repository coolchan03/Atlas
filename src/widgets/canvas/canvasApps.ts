/** The phone's apps with a launcher icon, for the canvas widget's app: taps (AtlasWidgets.listLaunchableApps on Android). */
import { NativeModules } from 'react-native';

export interface LaunchableApp { label: string; package: string }

type AppsModule = { listLaunchableApps?: () => Promise<string> };

/** The apps, sorted by name, or an empty list where the phone cannot say (web, Windows, older builds). */
export async function launchableApps(): Promise<LaunchableApp[]> {
  const module = NativeModules?.AtlasWidgets as AppsModule | undefined;
  if (!module?.listLaunchableApps) return [];
  try {
    const parsed: unknown = JSON.parse(await module.listLaunchableApps());
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((a): a is LaunchableApp => !!a && typeof a.label === 'string' && typeof a.package === 'string');
  } catch {
    return [];
  }
}

/** Names of the saved scheduled tasks, for run: taps. */
export function savedTaskNames(): string[] {
  const { useSchedule } = require('../../schedule/store');
  return (useSchedule.getState().tasks as Array<{ name: string }>).map((t) => t.name).filter(Boolean);
}
