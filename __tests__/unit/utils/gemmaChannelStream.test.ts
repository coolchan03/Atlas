/** Gemma 4 reasoning channel streaming parser: split delimiters, chunk boundaries, and no over-stripping. */
import {
  GEMMA_THOUGHT_CLOSE, GEMMA_THOUGHT_OPEN, GemmaChannelStreamParser, splitGemmaChannels,
} from '../../../src/utils/gemmaChannelStream';

const RAW = `${GEMMA_THOUGHT_OPEN}\nweigh the options${GEMMA_THOUGHT_CLOSE}The answer.`;

function feed(chunks: string[]): { content: string; reasoning: string } {
  const parser = new GemmaChannelStreamParser();
  let content = '';
  let reasoning = '';
  for (const chunk of chunks) {
    const out = parser.push(chunk);
    content += out.content;
    reasoning += out.reasoning;
  }
  const tail = parser.flush();
  return { content: content + tail.content, reasoning: reasoning + tail.reasoning };
}

describe('GemmaChannelStreamParser', () => {
  it('splits a complete thought channel from the answer and drops the newline after the opener', () => {
    expect(splitGemmaChannels(RAW)).toEqual({ content: 'The answer.', reasoning: 'weigh the options' });
  });

  it('does not leak delimiter fragments when every split point falls inside a tag', () => {
    for (let cut = 1; cut < RAW.length; cut++) {
      expect(feed([RAW.slice(0, cut), RAW.slice(cut)])).toEqual({ content: 'The answer.', reasoning: 'weigh the options' });
    }
  });

  it('handles one character per chunk', () => {
    expect(feed(RAW.split(''))).toEqual({ content: 'The answer.', reasoning: 'weigh the options' });
  });

  it('handles an empty thought with the closer immediately after the opener', () => {
    expect(splitGemmaChannels(`${GEMMA_THOUGHT_OPEN}${GEMMA_THOUGHT_CLOSE}Hi there`)).toEqual({ content: 'Hi there', reasoning: '' });
    expect(feed([`${GEMMA_THOUGHT_OPEN}${GEMMA_THOUGHT_CLOSE}Hi there`])).toEqual({ content: 'Hi there', reasoning: '' });
  });

  it('keeps ordinary angle brackets and a plain <channel> word untouched', () => {
    const text = 'Use <channel> and <div class="x"> and <b>bold</b> with a < b.';
    expect(splitGemmaChannels(text)).toEqual({ content: text, reasoning: '' });
    expect(feed(text.split(''))).toEqual({ content: text, reasoning: '' });
  });

  it('keeps code fences and angle brackets inside the answer and supports a second channel block', () => {
    const text = `${GEMMA_THOUGHT_OPEN}\nfirst thought${GEMMA_THOUGHT_CLOSE}Use \`<div>\` here.\n${GEMMA_THOUGHT_OPEN}\nsecond thought${GEMMA_THOUGHT_CLOSE}Done.`;
    expect(splitGemmaChannels(text)).toEqual({ content: 'Use `<div>` here.\nDone.', reasoning: 'first thoughtsecond thought' });
    expect(feed([text.slice(0, 25), text.slice(25, 70), text.slice(70)])).toEqual({
      content: 'Use `<div>` here.\nDone.', reasoning: 'first thoughtsecond thought',
    });
  });

  it('releases a dangling partial opener as plain content at the end of the stream', () => {
    expect(feed(['abc <|chan'])).toEqual({ content: 'abc <|chan', reasoning: '' });
  });

  it('reports when a thought is still open', () => {
    const parser = new GemmaChannelStreamParser();
    parser.push(`${GEMMA_THOUGHT_OPEN}\nstill thinking`);
    expect(parser.isInThought()).toBe(true);
    parser.push(GEMMA_THOUGHT_CLOSE);
    expect(parser.isInThought()).toBe(false);
  });
});
