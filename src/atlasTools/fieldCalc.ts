/**
 * Offline field calculators. Each function is the formula the screen shows,
 * so the number on screen can be checked by hand.
 */

/** True for finite numbers above zero. NaN and non-numbers fail. */
const isPositive = (n: number): boolean => Number.isFinite(n) && n > 0;

/** Share of rated panel output that reaches the battery after heat, dust, wiring and charge losses. */
export const SOLAR_DERATE = 0.75;

/**
 * Panel size in watts: daily energy / (peak sun hours x derate).
 * Example: 1000 Wh a day, 4 sun hours, 0.75 derate -> 333 W.
 */
export function solarPanelWatts(dailyWh: number, sunHours: number, derate: number = SOLAR_DERATE): number {
  if (!isPositive(dailyWh) || !isPositive(sunHours) || !isPositive(derate) || derate > 1) return NaN;
  return dailyWh / (sunHours * derate);
}

/** Speed of light in m/s (exact). */
const C_M_PER_S = 299792458;

/**
 * First Fresnel zone radius at a point along a radio path, in metres.
 * d1Km and d2Km are the distances from each end; fGhz is the frequency in GHz.
 * r = sqrt(lambda * d1 * d2 / (d1 + d2)).
 */
export function fresnelRadiusM(d1Km: number, d2Km: number, fGhz: number): number {
  if (!Number.isFinite(d1Km) || !Number.isFinite(d2Km) || d1Km < 0 || d2Km < 0 || !isPositive(d1Km + d2Km) || !isPositive(fGhz)) return NaN;
  const lambdaM = C_M_PER_S / (fGhz * 1e9);
  const d1M = d1Km * 1000;
  const d2M = d2Km * 1000;
  return Math.sqrt((lambdaM * d1M * d2M) / (d1M + d2M));
}

/** Rule of thumb: keep 60% of the first Fresnel zone clear of obstacles. */
export const FRESNEL_CLEARANCE = 0.6;

/** Clearance needed at the midpoint of a path, in metres (60% of the first zone). */
export function requiredClearanceM(distanceKm: number, fGhz: number): number {
  return FRESNEL_CLEARANCE * fresnelRadiusM(distanceKm / 2, distanceKm / 2, fGhz);
}
