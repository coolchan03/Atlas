/**
 * A value worked out from the window size that re-renders only when the value itself changes, not on every pixel of a
 * window drag. Use it for things that change in steps (which navigation to show, whether a sidebar fits); use
 * useWindowDimensions only where the exact size matters.
 */
import { useEffect, useState } from 'react';
import { Dimensions } from 'react-native';

export function useWindowDerived<T extends string | number | boolean>(derive: (width: number, height: number) => T): T {
  const read = (): T => { const d = Dimensions.get('window'); return derive(d.width, d.height); };
  const [value, setValue] = useState<T>(read);
  useEffect(() => {
    setValue(read());
    const sub = Dimensions.addEventListener('change', () => setValue(read()));
    return () => sub?.remove?.();
    // `derive` changes when its inputs do; re-read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derive]);
  return value;
}
