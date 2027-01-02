/** The page check script is valid JavaScript and only exercises controls when asked. */
/* eslint-disable no-new-func -- the test parses the generated page-check script as JavaScript. */
import { checkPageScript } from '../../../src/services/sandbox/sandboxPage';

describe('checkPageScript control exercise', () => {
  it('builds a valid script without control exercise by default', () => {
    const script = checkPageScript('r1', '<button>Go</button>');
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain('var EXERCISE = false;');
  });

  it('builds a valid script that presses controls and reports inactive ones when asked', () => {
    const script = checkPageScript('r2', '<button>Go</button><input type="checkbox" aria-label="Power">', { exerciseControls: true });
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain('var EXERCISE = true;');
    expect(script).toContain('inactive');
    expect(script).toContain('querySelectorAll');
    expect(script).toContain('within 8 seconds');
    expect(script).toContain('7500');
  });
});
