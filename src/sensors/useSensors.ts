import { useEffect, useRef, useState } from 'react';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { graphPoint, NEEDS_PERMISSION, uniqueSensors, type ListedSensor } from './sensorCatalog';

const Native: any = Platform.OS === 'android' ? NativeModules.AtlasSensor : undefined;
/** How often the screen takes the newest readings, so numbers settle enough to read. */
export const SENSOR_TICK_MS = 500;
/** Points kept for each live graph: 60 ticks is the last 30 seconds. */
export const HISTORY_POINTS = 60;

export interface SensorsState {
  /** False when this build or phone cannot list sensors. */
  available: boolean;
  sensors: ListedSensor[];
  values: Record<number, number[]>;
  /** Recent points for each sensor's graph, oldest first; each point holds one value per line. */
  history: Record<number, number[][]>;
  /** Types that were asked to report but could not (missing or needs a permission). */
  silent: number[];
}

/** Adds the newest reading of each sensor to its graph, keeping the last HISTORY_POINTS. */
export function addPoints(history: Record<number, number[][]>, values: Record<number, number[]>): Record<number, number[][]> {
  const next: Record<number, number[][]> = { ...history };
  for (const [key, v] of Object.entries(values)) {
    const type = Number(key);
    const point = graphPoint(type, v);
    if (point) next[type] = [...(history[type] ?? []), point].slice(-HISTORY_POINTS);
  }
  return next;
}

/**
 * Every sensor the phone has, each one reporting while the screen is open. Phones send readings many times a second; they are
 * gathered and shown twice a second, which keeps the screen calm and the graphs smooth.
 */
export function useSensors(): SensorsState {
  const [state, setState] = useState<SensorsState>({ available: !!Native?.listSensors, sensors: [], values: {}, history: {}, silent: [] });
  const latest = useRef<Record<number, number[]>>({});
  useEffect(() => {
    if (!Native?.listSensors) return;
    let alive = true;
    const started: number[] = [];
    const em = new NativeEventEmitter(Native);
    const sub = em.addListener('AtlasSensorValue', (e: { type: number; values: number[] }) => { latest.current[e.type] = e.values; });
    const tick = setInterval(() => {
      const values = latest.current;
      setState((s) => {
        // Every sensor with a reading gets a point each tick, so a still reading draws a flat line instead of stopping.
        const merged = { ...s.values, ...values };
        return { ...s, values: merged, history: addPoints(s.history, merged) };
      });
      latest.current = {};
    }, SENSOR_TICK_MS);
    (async () => {
      const sensors = uniqueSensors(await Native.listSensors());
      if (!alive) return;
      setState((s) => ({ ...s, sensors }));
      const silent: number[] = [];
      for (const sensor of sensors) {
        if (NEEDS_PERMISSION.has(sensor.type)) { silent.push(sensor.type); continue; }
        const ok = await Native.startSensor(sensor.type).catch(() => false);
        if (ok) started.push(sensor.type); else silent.push(sensor.type);
      }
      if (alive) setState((s) => ({ ...s, silent }));
    })().catch(() => undefined);
    return () => { alive = false; clearInterval(tick); sub.remove(); started.forEach((t) => Native.stopSensor(t).catch(() => undefined)); };
  }, []);
  return state;
}
