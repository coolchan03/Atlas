import { appLinkTarget } from '../../src/navigation/appLinks';

describe('launcher shortcut links', () => {
  it('knows the four shortcut targets and nothing else', () => {
    expect(appLinkTarget('atlas://app/chat')).toBe('chat');
    expect(appLinkTarget('atlas://app/CALL/')).toBe('call');
    expect(appLinkTarget('atlas://app/assist')).toBe('assist');
    expect(appLinkTarget('atlas://app/lookup')).toBe('lookup');
    expect(appLinkTarget('atlas://app/record')).toBe('record');
    expect(appLinkTarget('atlas://app/brief')).toBe('brief');
    expect(appLinkTarget('atlas://app/schedule')).toBe('schedule');
    expect(appLinkTarget('atlas://app/feed')).toBe('feed');
    expect(appLinkTarget('atlas://app/music')).toBe('music');
    expect(appLinkTarget('atlas://app/delete-everything')).toBeNull();
    expect(appLinkTarget('atlas://sync?id=abc&key=xyz')).toBeNull();
    expect(appLinkTarget('https://example.com/chat')).toBeNull();
    expect(appLinkTarget(null)).toBeNull();
  });
});

describe('ask and run links', () => {
  const { parseAppLink } = require('../../src/navigation/appLinks');
  it('reads the question of an ask link and the task of a run link', () => {
    expect(parseAppLink('atlas://app/ask?q=What%27s%20on%20today%3F')).toEqual({ target: 'ask', text: "What's on today?" });
    expect(parseAppLink('atlas://app/ask?q=weather+this+week')).toEqual({ target: 'ask', text: 'weather this week' });
    expect(parseAppLink('atlas://app/run?task=Morning%20news')).toEqual({ target: 'run', text: 'Morning news' });
    expect(parseAppLink('atlas://app/chat?x=1')).toEqual({ target: 'chat' });
  });
  it('reads the shared text of a lookup link, and keeps a lookup link with no text', () => {
    expect(parseAppLink('atlas://app/lookup?text=Golden%20Gate%20Bridge')).toEqual({ target: 'lookup', text: 'Golden Gate Bridge' });
    expect(parseAppLink('atlas://app/lookup?q=Open%2024%20hours')).toEqual({ target: 'lookup', text: 'Open 24 hours' });
    expect(parseAppLink('atlas://app/lookup')).toEqual({ target: 'lookup' });
    expect(parseAppLink('atlas://app/lookup?text=')).toEqual({ target: 'lookup' });
    expect(parseAppLink('atlas://app/lookup?text=%E0%A4%A')).toEqual({ target: 'lookup' });
  });
  it('turns down ask and run links with nothing to ask or run, or bad escapes', () => {
    expect(parseAppLink('atlas://app/ask')).toBeNull();
    expect(parseAppLink('atlas://app/ask?q=')).toBeNull();
    expect(parseAppLink('atlas://app/run?q=Morning')).toBeNull();
    expect(parseAppLink('atlas://app/ask?q=%E0%A4%A')).toBeNull();
  });
});
