/**
 * The live shell plan for this window. Recomputes on resize, rotation, fold and unfold (useWindowDimensions changes and the
 * fold reports from windowInfo), so every screen that asks gets the same answer. Layout changes only re-plan the frame:
 * screens stay mounted, so drafts, scroll positions and open documents are kept (see docs/design/ATLANTIS_DESIGN_SYSTEM.md).
 */
import { useEffect, useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useAppStore } from '../stores/appStore';
import { currentTarget } from '../platform/featureSupport';
import { useDesktopLayout } from '../windowsHost/desktopLayout';
import { planShell, type ShellPlan, type ShellTarget } from './shell';
import { startWindowInfo, useWindowInfo } from './windowInfo';
import { useShellPrefs } from './shellPrefs';

export function useShell(): ShellPlan {
  const { width, height } = useWindowDimensions();
  useEffect(() => { startWindowInfo(); }, []);
  const folds = useWindowInfo((s) => s.folds);
  const easyMode = useAppStore((s) => s.settings?.appearance?.layoutMode === 'focus');
  const sidebarWidth = useDesktopLayout((s) => s.sidebarWidth);
  const sidebarCollapsed = useShellPrefs((s) => s.sidebarCollapsed);
  const inspectorOpen = useShellPrefs((s) => s.inspectorOpen);
  const target = currentTarget() as ShellTarget;
  return useMemo(
    () => planShell({ width, height, target, folds, easyMode, sidebarWidth, sidebarCollapsed, inspectorOpen }),
    [width, height, target, folds, easyMode, sidebarWidth, sidebarCollapsed, inspectorOpen],
  );
}
