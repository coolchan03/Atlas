import { headingDrift } from '../../../src/atlasTools/navDrift';

describe('navigation drift', () => {
  it('a 5 degree heading error over 1000 m is about 87 m off the line to the right', () => {
    const d = headingDrift(1000, 5);
    expect(d).not.toBeNull();
    expect(d!.sideways).toBeCloseTo(87.2, 1);
    expect(d!.along).toBeCloseTo(996.2, 1);
  });

  it('refuses a negative distance or an angle outside the circle', () => {
    expect(headingDrift(-1, 5)).toBeNull();
    expect(headingDrift(100, 200)).toBeNull();
    expect(headingDrift(Number.NaN, 5)).toBeNull();
  });
});
