/** Native code reports -999 (or nothing) when the phone gives no battery temperature; show no card then instead of "-999°C". */
export function realBatteryTemp(t: unknown): number | null {
  return typeof t === 'number' && Number.isFinite(t) && t > -50 && t < 120 ? t : null;
}
