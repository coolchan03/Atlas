import { fresnelRadiusM, requiredClearanceM, solarPanelWatts } from '../../../src/atlasTools/fieldCalc';

describe('field calculators', () => {
  it('solar: 1000 Wh a day with 4 sun hours and 0.75 derate needs about 333 W', () => {
    expect(solarPanelWatts(1000, 4)).toBeCloseTo(333.33, 2);
    expect(solarPanelWatts(1000, 4, 1)).toBeCloseTo(250, 6);
  });

  it('solar: refuses impossible inputs instead of returning a number', () => {
    expect(solarPanelWatts(0, 4)).toBeNaN();
    expect(solarPanelWatts(1000, 0)).toBeNaN();
  });

  it('fresnel: midpoint of a 10 km path at 2.4 GHz matches sqrt(lambda * d1 * d2 / (d1 + d2))', () => {
    const lambda = 0.299792458 / 2.4;
    const expected = Math.sqrt((lambda * 5000 * 5000) / 10000);
    expect(fresnelRadiusM(5, 5, 2.4)).toBeCloseTo(expected, 6);
    expect(fresnelRadiusM(5, 5, 2.4)).toBeCloseTo(17.67, 2);
  });

  it('fresnel: 60% clearance of that midpoint zone is about 10.6 m', () => {
    expect(requiredClearanceM(10, 2.4)).toBeCloseTo(0.6 * 17.67, 1);
  });
});
