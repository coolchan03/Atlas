/**
 * Where an expanded widget goes. By default it opens the standalone screen (phones). A wide shell (Windows, tablet,
 * unfolded foldable) installs its own presenter that opens the same instance in a workspace tab or panel instead.
 */
import type { WidgetInstance } from './types';
import { getWidget } from './registry';

export type Presenter = (instance: WidgetInstance) => boolean;

let workspacePresenter: Presenter | undefined;

/** The wide shells call this once. Return true when the instance was shown in a tab or panel; false falls back to the screen. */
export function setWorkspacePresenter(p: Presenter | undefined): void { workspacePresenter = p; }

/** Navigation is passed in so this file stays free of React and testable. */
export function presentWidget(instance: WidgetInstance, navigate: (route: string, params?: object) => void): 'workspace' | 'standalone' {
  if (workspacePresenter?.(instance)) return 'workspace';
  const def = getWidget(instance.widgetId);
  if (def?.route) navigate(def.route.name, { ...(def.route.params ?? {}), instanceId: instance.id });
  else navigate('Widget', { instanceId: instance.id });
  return 'standalone';
}
