import { pageScript } from '../../../src/services/browser/pageScript';

describe('browser page script commands', () => {
  it('builds scroll, back and key commands that report back with the request number', () => {
    const scroll = pageScript('b1', { op: 'scroll', direction: 'down', amount: 500 });
    expect(scroll).toContain('var REQ = "b1"');
    expect(scroll).toContain('window.scrollBy(0, 1 * 500)');
    expect(scroll).toContain('post({ ok: true })');
    const back = pageScript('b2', { op: 'back' });
    expect(back).toContain('history.back()');
    const key = pageScript('b3', { op: 'key', key: 'Enter' });
    expect(key).toContain("KeyboardEvent('keydown'");
    expect(key).toContain('"Enter"');
  });
});
