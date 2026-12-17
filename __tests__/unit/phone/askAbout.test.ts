/** Asking about one part of a reply: only that part goes in, cut when long, and only where a chat is open. */
const mockRoute = { name: 'Chat' };
jest.mock('../../../src/utils/navigationRef', () => ({ navigationRef: { isReady: () => true, getCurrentRoute: () => mockRoute } }));

import { askAbout, canAskHere, chartForAsk, codeForAsk } from '../../../src/phone/askAbout';
import { useChatStore } from '../../../src/stores/chatStore';
import { useQuoteDraft } from '../../../src/utils/quoteDraft';

beforeEach(() => {
  mockRoute.name = 'Chat';
  useQuoteDraft.setState({ text: '', conversationId: null });
  useChatStore.setState({ activeConversationId: 'c1', conversations: [] } as never);
});

describe('codeForAsk', () => {
  it('fences the block with its language', () => {
    expect(codeForAsk('a = 1\n', 'py')).toBe('```py\na = 1\n```\n\n');
  });
  it('keeps only the first lines of a long block and says so', () => {
    const code = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
    const out = codeForAsk(code, 'txt', 10);
    expect(out).toContain('line 9');
    expect(out).not.toContain('line 10\n');
    expect(out).toContain('(The first 10 of 100 lines.)');
  });
  it('gives nothing for an empty block', () => expect(codeForAsk('  \n ')).toBe(''));
});

describe('chartForAsk', () => {
  it('turns the chart into a small table of its numbers', () => {
    const out = chartForAsk({ title: 'Sales', labels: ['Jan', 'Feb'], values: [3, 5], series: [{ name: 'Sales', values: [3, 5] }, { name: 'Costs', values: [1, 2] }] });
    expect(out).toContain('Chart: Sales');
    expect(out).toContain('| | Sales | Costs |');
    expect(out).toContain('| Feb | 5 | 2 |');
  });
});

describe('askAbout', () => {
  it('fills the open chat\'s box and sends nothing', () => {
    expect(askAbout('part')).toBe(true);
    expect(useQuoteDraft.getState()).toMatchObject({ text: 'part', conversationId: 'c1' });
  });
  it('does nothing off the chat screen or with no chat open', () => {
    mockRoute.name = 'Artifacts';
    expect(canAskHere()).toBe(false);
    expect(askAbout('part')).toBe(false);
    mockRoute.name = 'Chat';
    useChatStore.setState({ activeConversationId: null } as never);
    expect(askAbout('part')).toBe(false);
    expect(useQuoteDraft.getState().text).toBe('');
  });
});
