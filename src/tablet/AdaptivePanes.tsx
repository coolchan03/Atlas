/**
 * Lays out one destination's list, open item and side panel on tablets and foldables (planWorkspace decides where).
 *
 * The three slots are always rendered in the same place in the tree and only moved, shown or hidden, so a fold, unfold,
 * rotation or resize never re-creates the chat inside: its scroll position, open sheets and unsent draft stay as they were.
 * Phones get one slot at a time, exactly as before.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useShell } from '../design/useShell';
import { useWindowInfo } from '../design/windowInfo';
import type { PaneRect } from '../design/shell';
import { useTheme } from '../theme';
import { planWorkspace, type Slot, type WorkspacePlan } from './workspacePlan';
import { useWorkspace } from './workspaceStore';

/** Lets a screen know it is inside a tablet pane (so it does not add a second document reader of its own, for example). */
export const InWorkspacePane = createContext<WorkspacePlan | null>(null);
export const useWorkspacePane = (): WorkspacePlan | null => useContext(InWorkspacePane);
/** The pane host a screen sits in (what is opened beside is kept per host). */
export const WorkspaceHostId = createContext<string | null>(null);
export const useWorkspaceHostId = (): string | null => useContext(WorkspaceHostId);

interface Props {
  /** Stable id of this host: what is opened beside it is kept under this id. */
  hostId: string;
  list?: React.ReactNode;
  main: React.ReactNode;
  context?: React.ReactNode;
  hasMain: boolean;
  /** Shown over the item when something could open beside it and nothing is (the "Open beside" button). */
  overlay?: React.ReactNode;
  /** Width the list would like. */
  listWidth?: number;
  /** For tests and the first frame: the box in window coordinates before it is measured. */
  initialBox?: PaneRect;
  testID?: string;
}

/** Reads the useIsFocused hook when a navigator is around; outside one (a test, a modal) the panes count as focused. */
function useFocusedSafe(): boolean {
  try { return useIsFocused(); } catch { return true; }
}

export interface WorkspaceNeeds { hasMain: boolean; hasContext: boolean; noList: boolean; listWidth?: number }

export function useWorkspacePlan(box: PaneRect, { hasMain, hasContext, noList, listWidth }: WorkspaceNeeds): WorkspacePlan {
  const shell = useShell();
  const folds = useWindowInfo((s) => s.folds);
  return useMemo(
    () => planWorkspace({ plan: shell, box, folds, hasMain, hasContext, noList, listWidth }),
    [shell, box, folds, hasMain, hasContext, noList, listWidth],
  );
}

export const AdaptivePanes: React.FC<Props> = ({ hostId, list, main, context, hasMain, overlay, listWidth, initialBox, testID }) => {
  const hasContext = useWorkspace((s) => !!s.besides[hostId]);
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const shell = useShell();
  const guess = useMemo<PaneRect>(() => initialBox ?? {
    x: shell.navWidth, y: 0, width: Math.max(0, window.width - shell.navWidth), height: window.height,
  }, [initialBox, shell.navWidth, window.width, window.height]);
  const [measured, setMeasured] = useState<PaneRect | null>(null);
  const ref = useRef<View>(null);
  const noList = list === undefined;
  const box = measured ?? guess;
  const plan = useWorkspacePlan(box, { hasMain, hasContext, noList, listWidth });

  // A new window size makes the old measurement stale; the next layout pass measures again.
  useEffect(() => { setMeasured(null); }, [window.width, window.height]);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const node = ref.current as unknown as { measureInWindow?: (cb: (...frame: number[]) => void) => void } | null;
    // The fold is reported in window coordinates, so the box needs its window position, not just its size.
    if (node?.measureInWindow) node.measureInWindow((...[x, y, w, h]) => setMeasured({ x, y, width: w || width, height: h || height }));
    else setMeasured({ x: Math.max(0, window.width - width), y: 0, width, height });
  }, [window.width]);

  // Something can open beside the chat here only if this layout would show it next to the chat (not instead of it).
  const focused = useFocusedSafe();
  const probe = useWorkspacePlan(box, { hasMain: true, hasContext: true, noList, listWidth });
  const capable = context !== undefined && focused && probe.context.visible && probe.main.visible;
  const register = useWorkspace((s) => s.registerBesideHost);
  const shellKind = useShell().kind;
  useEffect(() => (capable ? register(hostId, shellKind) : undefined), [capable, register, hostId, shellKind]);

  const slot = (s: Slot, id: string, node: React.ReactNode) => (
    <View
      testID={`${testID ?? 'workspace'}-${id}`}
      // Hidden slots stay mounted (display none keeps their state); shown ones are placed where the plan says.
      style={s.visible
        ? [styles.slot, { left: s.x, top: s.y, width: s.width, height: s.height },
          s.x > 0 && plan.mode !== 'tabletop' ? { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border } : null,
          s.y > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]
        : styles.hidden}
      accessibilityElementsHidden={!s.visible}
      importantForAccessibility={s.visible ? 'auto' : 'no-hide-descendants'}
    >
      {node}
    </View>
  );

  return (
    <WorkspaceHostId.Provider value={hostId}>
    <InWorkspacePane.Provider value={plan}>
      <View ref={ref} style={styles.box} onLayout={onLayout} testID={testID ?? 'workspace'}>
        {noList ? null : slot(plan.list, 'list', list)}
        {slot(plan.main, 'main', main)}
        {context === undefined ? null : slot(plan.context, 'context', context)}
        {overlay && capable && !hasContext && plan.main.visible && !plan.context.visible ? (
          <View pointerEvents="box-none" style={[styles.slot, { left: plan.main.x, top: plan.main.y, width: plan.main.width, height: plan.main.height }]}>{overlay}</View>
        ) : null}
        {plan.hinge ? <View pointerEvents="none" testID={`${testID ?? 'workspace'}-hinge`} style={[styles.slot, { left: plan.hinge.x, top: plan.hinge.y, width: plan.hinge.width, height: plan.hinge.height }]} /> : null}
      </View>
    </InWorkspacePane.Provider>
    </WorkspaceHostId.Provider>
  );
};

const styles = StyleSheet.create({
  box: { flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
  slot: { position: 'absolute', overflow: 'hidden' },
  hidden: { display: 'none' },
});
