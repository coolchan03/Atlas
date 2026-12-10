/**
 * Geo-reference of a photo of a paper map, from two anchor points: the pixel where a known place sits and its latitude and longitude,
 * given twice. The photo is taken as north-up with no rotation, and the two axes are straight in latitude and longitude. That fits a
 * small map or a city sheet; a large sheet, or a photo taken at an angle, drifts and must be corrected first. Two anchors cannot show
 * a rotation, so the caller should check a third known place before trusting the overlay. Pure.
 */

export interface Anchor { px: number; py: number; lat: number; lon: number }

export interface Georef {
  px: number; py: number; lat: number; lon: number;
  /** Degrees of longitude per pixel along x. */
  lonPerPx: number;
  /** Degrees of latitude per pixel along y (negative: latitude falls as y grows). */
  latPerPx: number;
}

const finite = (n: number): boolean => Number.isFinite(n);

/** Builds the mapping from two anchors. Null when the anchors are the same point, share a row or column, or hold impossible values. */
export function georefFromAnchors(a: Anchor, b: Anchor): Georef | null {
  const all = [a.px, a.py, a.lat, a.lon, b.px, b.py, b.lat, b.lon];
  if (!all.every(finite)) return null;
  if (Math.abs(a.lat) > 90 || Math.abs(b.lat) > 90 || Math.abs(a.lon) > 180 || Math.abs(b.lon) > 180) return null;
  if (a.px === b.px || a.py === b.py) return null;
  return {
    px: a.px,
    py: a.py,
    lat: a.lat,
    lon: a.lon,
    lonPerPx: (b.lon - a.lon) / (b.px - a.px),
    latPerPx: (b.lat - a.lat) / (b.py - a.py),
  };
}

/** Latitude and longitude of a pixel on the photo. */
export function pixelToLatLon(g: Georef, x: number, y: number): { lat: number; lon: number } {
  return { lat: g.lat + (y - g.py) * g.latPerPx, lon: g.lon + (x - g.px) * g.lonPerPx };
}

/** The pixel where a latitude and longitude sit on the photo. */
export function latLonToPixel(g: Georef, lat: number, lon: number): { x: number; y: number } {
  return { x: g.px + (lon - g.lon) / g.lonPerPx, y: g.py + (lat - g.lat) / g.latPerPx };
}
