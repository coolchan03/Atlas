import { georefFromAnchors, latLonToPixel, pixelToLatLon } from '../../../src/atlasMaps/photoGeoref';

describe('photo geo-reference from two anchors', () => {
  const g = georefFromAnchors(
    { px: 0, py: 0, lat: 50, lon: 10 },
    { px: 1000, py: 500, lat: 49.5, lon: 10.5 },
  );

  it('places the midpoint of the photo at the midpoint of the two anchors', () => {
    expect(g).not.toBeNull();
    const p = pixelToLatLon(g!, 500, 250);
    expect(p.lat).toBeCloseTo(49.75, 9);
    expect(p.lon).toBeCloseTo(10.25, 9);
  });

  it('converts back from a place to a pixel', () => {
    const xy = latLonToPixel(g!, 49.75, 10.25);
    expect(xy.x).toBeCloseTo(500, 6);
    expect(xy.y).toBeCloseTo(250, 6);
  });

  it('refuses anchors that cannot fix a scale: the same pixel, or two pixels on one row', () => {
    expect(georefFromAnchors({ px: 5, py: 5, lat: 50, lon: 10 }, { px: 5, py: 9, lat: 49, lon: 11 })).toBeNull();
    expect(georefFromAnchors({ px: 0, py: 3, lat: 50, lon: 10 }, { px: 9, py: 3, lat: 49, lon: 11 })).toBeNull();
  });

  it('refuses coordinates outside the world', () => {
    expect(georefFromAnchors({ px: 0, py: 0, lat: 95, lon: 10 }, { px: 9, py: 9, lat: 49, lon: 11 })).toBeNull();
  });
});
