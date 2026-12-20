/** The screen in front, followed live through the navigation container, for highlighting the sidebar and the tabs. */
import { useEffect, useState } from 'react';
import { navigationRef } from '../utils/navigationRef';

export interface CurrentRoute { name: string; params?: object }

const read = (): CurrentRoute | undefined => {
  if (!navigationRef.isReady() || typeof navigationRef.getCurrentRoute !== 'function') return undefined;
  const r = navigationRef.getCurrentRoute();
  return r ? { name: r.name, params: r.params as object | undefined } : undefined;
};

export function useCurrentRoute(): CurrentRoute | undefined {
  const [route, setRoute] = useState<CurrentRoute | undefined>(read);
  useEffect(() => {
    setRoute(read());
    const nav = navigationRef as unknown as { addListener?: (e: 'state', cb: () => void) => () => void };
    return nav.addListener?.('state', () => setRoute(read()));
  }, []);
  return route;
}
