/** React access to one widget instance: the same hook in every presentation, so they all show and edit one state. */
import { useCallback } from 'react';
import { useWidgetInstances } from './instances';
import { getWidget } from './registry';
import type { WidgetDefinition, WidgetInstance } from './types';

export function useWidget<S = unknown>(instanceId: string): {
  instance: WidgetInstance<S> | undefined;
  def: WidgetDefinition<S> | undefined;
  setState: (next: S | ((prev: S) => S), opts?: { dirty?: boolean }) => void;
  markSaved: () => void;
} {
  const instance = useWidgetInstances((s) => s.instances[instanceId]) as WidgetInstance<S> | undefined;
  const def = instance ? (getWidget(instance.widgetId) as WidgetDefinition<S> | undefined) : undefined;
  const setState = useCallback((next: S | ((prev: S) => S), opts?: { dirty?: boolean }) => {
    const store = useWidgetInstances.getState();
    const prev = store.instances[instanceId]?.state as S;
    store.setState(instanceId, typeof next === 'function' ? (next as (p: S) => S)(prev) : next, opts?.dirty);
  }, [instanceId]);
  const markSaved = useCallback(() => useWidgetInstances.getState().markSaved(instanceId), [instanceId]);
  return { instance, def, setState, markSaved };
}
