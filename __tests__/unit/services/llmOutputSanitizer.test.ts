/** Local model output sanitizer: Gemma/Qwen control-token leaks, streaming chunk splits and ordinary HTML. */
import {
  LocalOutputStreamSanitizer, partialControlMarkerLength, sanitizeLocalAnswer, sanitizeLocalReasoning,
  sanitizeLocalStreamText, stripLocalControlMarkers,
} from '../../../src/services/llmOutputSanitizer';

function streamThrough(chunks: string[]): string {
  const sanitizer = new LocalOutputStreamSanitizer();
  let out = '';
  for (const chunk of chunks) out += sanitizer.push(chunk);
  return out + sanitizer.flushAll();
}

describe('sanitizeLocalAnswer', () => {
  it('strips leaked Gemma channel tags around normal text', () => {
    expect(sanitizeLocalAnswer('Hello <channel>world')).toBe('Hello world');
    expect(sanitizeLocalAnswer('Use <channel> tags <channel|> and <|channel> too')).not.toMatch(/channel/i);
    expect(sanitizeLocalAnswer('<|channel|>final<|message|>The answer.')).toBe('The answer.');
    expect(sanitizeLocalAnswer('A <|channel>thought\nhidden<channel|>visible B')).toBe('visible B');
    expect(sanitizeLocalAnswer('Start<start_of_turn>model\nHello<end_of_turn>')).toBe('StartHello');
  });

  it('extracts the final answer from Qwen channel reasoning and think blocks', () => {
    expect(sanitizeLocalAnswer('<|channel|>analysis<|message|>secret steps<|channel|>final<|message|>Visible')).toBe('Visible');
    expect(sanitizeLocalAnswer('   \u003cthink\u003ehidden chain\u003c/think\u003e   The result.')).toBe('The result.');
    expect(sanitizeLocalAnswer('\u003c/think\u003eThe result.')).toBe('The result.');
    expect(sanitizeLocalAnswer('Plain  two  spaces')).toBe('Plain  two  spaces');
  });

  it('keeps ordinary HTML, code and unrelated angle-bracket words intact', () => {
    const html = 'Use <div class="box">Hi <b>there</b></div> and <channel-name>text</channel-name>.';
    expect(sanitizeLocalAnswer(html)).toBe(html);
    const code = '```html\n<span>ok</span>\n```\nDone.';
    expect(sanitizeLocalAnswer(code)).toBe(code);
    expect(sanitizeLocalAnswer('1 < 2 and 3 > 2')).toBe('1 < 2 and 3 > 2');
  });

  it('cleans reasoning without trimming its spacing', () => {
    expect(sanitizeLocalReasoning(' thought<channel> still')).toBe(' thought still');
    expect(sanitizeLocalReasoning('')).toBe('');
  });

  it('handles empty input and marker-only strings', () => {
    expect(sanitizeLocalAnswer('')).toBe('');
    expect(sanitizeLocalAnswer('<channel>')).toBe('');
    expect(stripLocalControlMarkers('  <|im_end|>  ')).toBe('');
  });

  it('can keep think and tool-call tags for the parsers while still removing channel leaks', () => {
    const thinking = 'Let me check. <channel>leak</channel><tool_call>{"name":"calculator"}</tool_call>';
    const kept = sanitizeLocalStreamText(thinking, { preserveThinkTags: true, preserveToolTags: true });
    expect(kept).toContain('<tool_call>');
    expect(kept).not.toMatch(/<channel>/i);
    const stream = new LocalOutputStreamSanitizer({ preserveThinkTags: true, preserveToolTags: true });
    const raw = 'Before  thinkingplan </think><tool_call>{"name":"x"}</tool_call>After';
    const out = [...raw].map((ch) => stream.push(ch)).join('') + stream.flushAll();
    expect(out).toBe(raw);
  });
});

describe('LocalOutputStreamSanitizer', () => {
  const leaky = 'Hello <channel>world <|channel|>final<|message|>again';
  const expected = 'Hello world again';

  it('strips a leaked <channel> token at every two-chunk split point', () => {
    for (let cut = 1; cut < leaky.length; cut += 1) {
      expect(streamThrough([leaky.slice(0, cut), leaky.slice(cut)])).toBe(expected);
    }
  });

  it('handles one character per chunk without leaking marker fragments', () => {
    expect(streamThrough(leaky.split(''))).toBe(expected);
  });

  it('keeps normal HTML and comparisons, including tags split across chunks', () => {
    const html = 'Use <div class="x">Hi <b>bold</b></div> where 2 < 3.';
    for (let cut = 1; cut < html.length; cut += 2) {
      expect(streamThrough([html.slice(0, cut), html.slice(cut)])).toBe(html);
    }
    expect(streamThrough(['2 <', ' 3'])).toBe('2 < 3');
    expect(streamThrough(['<b', '>bold</b>'])).toBe('<b>bold</b>');
  });

  it('drops a dangling control-token prefix at end of stream but keeps a lone less-than sign', () => {
    expect(streamThrough(['Hello <chan'])).toBe('Hello <chan');
    expect(streamThrough(['Hello <|chan'])).toBe('Hello ');
    expect(streamThrough(['2 <'])).toBe('2 <');
    expect(partialControlMarkerLength('abc <|chan')).toBe(6);
    expect(partialControlMarkerLength('abc <b')).toBe(0);
  });

  it('drops a Qwen channel label and message marker after a channel opener', () => {
    const text = 'Answer <|channel|>final<|message|>done';
    expect(streamThrough(text.split(''))).toBe('Answer done');
    expect(streamThrough(['<|channel|>', 'thought', '<|message|>', 'visible'])).toBe('visible');
  });
});
