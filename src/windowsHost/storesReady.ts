/**
 * Whether the saved chats, artifacts, tools and window layout have loaded from disk. Until they have, a restored tab cannot tell
 * a chat that is still loading from one that was deleted, so nothing is pruned or reopened before this is true.
 */
import { useEffect, useState } from 'react';
import { useChatStore } from '../stores/chatStore';
import { useArtifacts } from '../artifacts/store';
import { useWidgetInstances } from '../widgets/host';
import { useDesktopLayout } from './desktopLayout';

type Persisted = { persist?: { hasHydrated?: () => boolean; onFinishHydration?: (fn: () => void) => () => void } };

const stores = (): Persisted[] => [useChatStore, useArtifacts, useWidgetInstances, useDesktopLayout] as unknown as Persisted[];

export function storesReady(): boolean {
  return stores().every((s) => s.persist?.hasHydrated?.() ?? true);
}

export function useStoresReady(): boolean {
  const [ready, setReady] = useState(storesReady);
  useEffect(() => {
    if (ready) return undefined;
    const check = () => { if (storesReady()) setReady(true); };
    const offs = stores().map((s) => s.persist?.onFinishHydration?.(check));
    check();
    return () => offs.forEach((off) => off?.());
  }, [ready]);
  return ready;
}
