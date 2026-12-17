/**
 * Where an expanded widget goes. By default it opens the standalone screen (phones). A wide shell (Windows, tablet,
 * unfolded foldable) installs its own presenter that opens the same instance in a workspace tab or panel instead.
 */
import type { WidgetInstance } from './types';
import { getWidget } from './registry';

export type Presenter = (instance: WidgetInstance) => boolean;

/**
 * One presenter per shell, by key ('desktop', 'tablet'), so shells that are built separately never replace each other.
 * Each returns false when its shell is not the one on screen; the first that shows the instance wins, in the order they
 * were installed. Pass undefined to remove a shell's presenter.
 */
const presenters = new Map<string, Presenter>();

/** The wide shells call this. Return true when the instance was shown in a tab or panel; false falls back to the screen. */
export function setWorkspacePresenter(p: Presenter | undefined, shell = 'default'): void {
  if (p) presenters.set(shell, p);
  else presenters.delete(shell);
}

/** Navigation is passed in so this file stays free of React and testable. */
export function presentWidget(instance: WidgetInstance, navigate: (route: string, params?: object) => void): 'workspace' | 'standalone' {
  for (const p of presenters.values()) if (p(instance)) return 'workspace';
  const def = getWidget(instance.widgetId);
  if (def?.route) navigate(def.route.name, { ...(def.route.params ?? {}), instanceId: instance.id });
  else navigate('Widget', { instanceId: instance.id });
  return 'standalone';
}
