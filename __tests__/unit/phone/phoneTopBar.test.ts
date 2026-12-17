import { phoneTopBarOptions, PAGES_WITH_OWN_TOP_BAR } from '../../../src/phone/phoneTopBar';

describe('phoneTopBarOptions', () => {
  it('gives every phone page the shared top bar, except pages that draw their own', () => {
    for (const id of ['chats', 'workspace', 'agents', 'home', 'settings', 'library'] as const) {
      const options = phoneTopBarOptions(id, true);
      expect(options.headerShown).toBe(true);
      expect(typeof options.header).toBe('function');
    }
    for (const id of PAGES_WITH_OWN_TOP_BAR) expect(phoneTopBarOptions(id, true)).toEqual({});
  });

  it('adds nothing on a rail or sidebar', () => {
    expect(phoneTopBarOptions('chats', false)).toEqual({});
  });
});
