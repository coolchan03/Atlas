/**
 * Which navigation the shell shows (bottom bar, rail or sidebar) and its destinations, for the navigator itself. Unlike
 * useShell it does not re-render while a window is dragged wider or narrower, only when the navigation actually changes,
 * so the tab bar is not redrawn on every pixel of a resize.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { useAppStore } from '../stores/appStore';
import { currentTarget } from '../platform/featureSupport';
import { useDesktopLayout } from '../windowsHost/desktopLayout';
import { planShell, type ShellPlan, type ShellTarget } from './shell';
import { startWindowInfo, useWindowInfo } from './windowInfo';
import { useShellPrefs } from './shellPrefs';
import { useWindowDerived } from './useWindowDerived';

export function useShellNav(): Pick<ShellPlan, 'kind' | 'nav' | 'destinations'> {
  useEffect(() => { startWindowInfo(); }, []);
  const folds = useWindowInfo((s) => s.folds);
  const easyMode = useAppStore((s) => s.settings?.appearance?.layoutMode === 'focus');
  const sidebarWidth = useDesktopLayout((s) => s.sidebarWidth);
  const sidebarCollapsed = useShellPrefs((s) => s.sidebarCollapsed);
  const target = currentTarget() as ShellTarget;
  const derive = useCallback((width: number, height: number) => {
    const p = planShell({ width, height, target, folds, easyMode, sidebarWidth, sidebarCollapsed, inspectorOpen: false });
    return `${p.kind}|${p.nav}|${p.destinations.join(',')}`;
  }, [target, folds, easyMode, sidebarWidth, sidebarCollapsed]);
  const key = useWindowDerived(derive);
  return useMemo(() => {
    const [kind, nav, list] = key.split('|');
    return { kind: kind as ShellPlan['kind'], nav: nav as ShellPlan['nav'], destinations: (list ? list.split(',') : []) as ShellPlan['destinations'] };
  }, [key]);
}
