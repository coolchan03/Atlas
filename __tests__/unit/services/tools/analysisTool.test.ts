import { ANALYSIS_TOOL } from '../../../../src/analysis/toolDefinition';
import { classifyTool } from '../../../../src/services/tools/toolPolicy';

describe('science analysis tool listing', () => {
  it('tells the model about the science branch methods and treats analysis as a free read', () => {
    expect(ANALYSIS_TOOL.description).toMatch(/chemistry, physics, astronomy, biology, meteorology and earth science/);
    for (const method of ['dilution', 'half-life', 'ohms-law', 'kinematics', 'escape-velocity', 'orbital-period', 'population-growth', 'dew-point', 'wind-chill', 'earthquake-energy']) {
      expect(ANALYSIS_TOOL.description).toContain(method);
    }
    expect(classifyTool('analysis')).toBe('read');
  });
});
