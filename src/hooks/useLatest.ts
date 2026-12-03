import { useRef } from 'react';

/**
 * The newest value, readable from an effect that must run only on its own trigger. Reading a value through this ref
 * does not make it a dependency, so an effect such as a mount-time animation runs once per trigger, not once per render,
 * while still seeing the current props when it does run.
 */
export function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
