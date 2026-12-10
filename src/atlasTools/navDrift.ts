/**
 * Navigation drift: how far off the intended line a walker or boat ends up when the heading is wrong by a fixed angle over a leg.
 * Sideways = distance x sin(error); along = distance x cos(error). Assumes the error stays the same over the whole leg; a changing
 * compass heading or a current is not included. Pure, so the number on screen can be checked by hand.
 */

export interface HeadingDrift {
  /** Metres off the intended line. Positive is to the right of the line, negative to the left. */
  sideways: number;
  /** Metres covered along the intended line. */
  along: number;
}

/** Drift after walking `distanceM` metres with the heading wrong by `headingErrorDeg` (signed, -180 to 180). Null for impossible inputs. */
export function headingDrift(distanceM: number, headingErrorDeg: number): HeadingDrift | null {
  if (!Number.isFinite(distanceM) || distanceM < 0) return null;
  if (!Number.isFinite(headingErrorDeg) || Math.abs(headingErrorDeg) > 180) return null;
  const rad = (headingErrorDeg * Math.PI) / 180;
  return { sideways: distanceM * Math.sin(rad), along: distanceM * Math.cos(rad) };
}
