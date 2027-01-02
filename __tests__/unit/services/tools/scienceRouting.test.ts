import { relevantTools } from '../../../../src/services/tools/relevantTools';
import { EXTRA_TOOL_GROUPS } from '../../../../src/services/tools/extraTools';
import { AVAILABLE_TOOLS } from '../../../../src/services/tools/registry';

const enabled = ['analysis', 'science_data', 'study_math', 'study_helpers', 'test_hypothesis', 'calculator'];

describe('science and maths tools are offered and grouped', () => {
  it('offers the analysis tool for science questions across several branches', () => {
    for (const message of [
      'What is Ohm\'s law for 12 volts and 3 ohms?',
      'How fast must a rocket go to reach escape velocity on Mars?',
      'What is the orbital period of a satellite 400 km above Earth?',
      'When does the dew point cause fog at 18 C and 80% humidity?',
      'How much stronger is a magnitude 7 earthquake than a magnitude 5?',
      'How long until a bacteria population doubles at 3% growth?',
      'What is the half-life of a sample after 4 half-lives?',
      'Dilute 50 mL of 2 M acid to 0.5 M. What volume is needed?',
      'What is the kinetic energy and acceleration after 5 seconds?',
    ]) {
      expect(relevantTools(message, enabled)).toContain('analysis');
    }
  });

  it('does not offer the analysis tool for an unrelated message', () => {
    expect(relevantTools('Write me a poem about the sea', enabled)).not.toContain('analysis');
  });

  it('keeps every science group tool in the registry, once', () => {
    const ids = new Set(AVAILABLE_TOOLS.map((tool) => tool.id));
    const groups = EXTRA_TOOL_GROUPS.filter((group) => group.id === 'science');
    expect(groups).toHaveLength(1);
    for (const tool of groups[0].tools) expect(ids.has(tool)).toBe(true);
    expect(groups[0].tools).toEqual(expect.arrayContaining(['analysis', 'science_data', 'study_math', 'study_helpers', 'test_hypothesis']));
    // No tool belongs to two permission groups (toolSections shows the first only).
    const seen = new Set<string>();
    for (const group of EXTRA_TOOL_GROUPS) for (const tool of group.tools) {
      expect(seen.has(tool)).toBe(false);
      seen.add(tool);
    }
  });
});
