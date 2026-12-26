/** S2-06 Travel Phrases: situation categories, phrase of the day, reply validation and the optional local cache. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  PHRASE_CATEGORIES, PHRASE_CATEGORY_OF, categoryOf, categoryMeta, entriesInCategory, phraseCacheKey,
  phraseEntries, phraseOfDay, usesRomanLine,
} from '../../../src/phrases/catalog';
import { PHRASE_LANGUAGES, PHRASES_EN } from '../../../src/phrases/data';
import {
  PHRASE_CACHE_KEY, cleanLine, clearCachedPhrases, listCachedPhrases, scriptFor, translatePhrase,
  validateGeneratedPhrase,
} from '../../../src/phrases/aiPhrases';

const es = PHRASE_LANGUAGES.find((l) => l.code === 'es-ES')!;
const ja = PHRASE_LANGUAGES.find((l) => l.code === 'ja-JP')!;

beforeEach(async () => {
  await clearCachedPhrases();
  await AsyncStorage.clear();
});

describe('phrase catalog', () => {
  it('puts every offline phrase in one situation category and keeps the phrase indexes unchanged', () => {
    expect(PHRASE_CATEGORY_OF).toHaveLength(PHRASES_EN.length);
    for (const lang of PHRASE_LANGUAGES) {
      expect(lang.phrases).toHaveLength(PHRASES_EN.length);
      expect(phraseEntries(lang)).toHaveLength(PHRASES_EN.length);
    }
    const used = new Set(PHRASE_CATEGORY_OF);
    for (const c of PHRASE_CATEGORIES) expect(used.has(c.id)).toBe(true);
    expect(categoryOf(0)).toBe('emergency');
    expect(categoryOf(1)).toBe('health');
    expect(categoryMeta('health')).toMatchObject({ label: 'Health', icon: 'heart' });
    expect(categoryMeta('missing' as never).id).toBe('emergency');
  });

  it('filters offline phrases by situation and keeps English, text, pronunciation and category together', () => {
    const health = entriesInCategory(es, 'health');
    expect(health.map((e) => e.english)).toContain('I need a doctor.');
    expect(health.every((e) => e.category === 'health')).toBe(true);
    expect(health.find((e) => e.english === 'I need a doctor.')).toMatchObject({ text: 'Necesito un médico.', category: 'health' });
    expect(entriesInCategory(es, 'all')).toHaveLength(PHRASES_EN.length);
    expect(entriesInCategory(es, 'stay').map((e) => e.english)).toEqual(['I need a place to sleep.']);
    const japanese = entriesInCategory(ja, 'emergency').find((e) => e.index === 0);
    expect(japanese).toMatchObject({ text: '助けて！', roman: 'Tasukete!' });
  });

  it('gives one stable phrase of the day per language and day', () => {
    const day = new Date(2026, 11, 26, 9, 0, 0);
    const later = new Date(2026, 11, 26, 23, 59, 0);
    expect(phraseOfDay(es, day)).toEqual(phraseOfDay(es, later));
    expect(categoryOf(phraseOfDay(es, day).index)).toBe(phraseOfDay(es, day).category);
    expect(phraseOfDay(ja, day).text.length).toBeGreaterThan(0);
    const next = new Date(2026, 11, 27, 9, 0, 0);
    const changed = PHRASE_LANGUAGES.some((l) => phraseOfDay(l, day).index !== phraseOfDay(l, next).index);
    expect(changed).toBe(true);
  });

  it('normalizes cache keys and reports which languages need a pronunciation line', () => {
    expect(phraseCacheKey('es-ES', '  Thank   YOU ')).toBe('es-ES|thank you');
    expect(usesRomanLine('ja-JP')).toBe(true);
    expect(usesRomanLine('zh-CN')).toBe(true);
    expect(usesRomanLine('ar')).toBe(true);
    expect(usesRomanLine('hi-IN')).toBe(true);
    expect(usesRomanLine('ru-RU')).toBe(true);
    expect(usesRomanLine('es-ES')).toBe(false);
    expect(scriptFor('ja-JP')?.test('こんにちは')).toBe(true);
    expect(scriptFor('es-ES')).toBeNull();
  });
});

describe('generated phrase validation', () => {
  it('accepts one clean phrase, strips quotes, labels, code fences and thinking', () => {
    expect(cleanLine('  Translation: "Hola"  ')).toBe('Hola');
    expect(validateGeneratedPhrase(' Hola. ', es, 'Hello')).toEqual({ ok: true, text: 'Hola.' });
    expect(validateGeneratedPhrase('```\nHola\n```', es, 'Hello')).toEqual({ ok: true, text: 'Hola' });
    expect(validateGeneratedPhrase('Thinking: hmm\nHola', es, 'Hello')).toMatchObject({ ok: false });
    expect(validateGeneratedPhrase('Thinking: hmm', es, 'Hello').ok).toBe(false);
    expect(validateGeneratedPhrase('Hola', es, 'Hello')).toEqual({ ok: true, text: 'Hola' });
    expect(validateGeneratedPhrase('Hola\nHola otra vez', es, 'Hello')).toMatchObject({ ok: false });
  });

  it('keeps a Japanese pronunciation line when it is Latin letters and rejects a second native line', () => {
    expect(validateGeneratedPhrase('こんにちは\nKonnichiwa', ja, 'Hello')).toEqual({ ok: true, text: 'こんにちは', roman: 'Konnichiwa' });
    expect(validateGeneratedPhrase('こんにちは', ja, 'Hello')).toEqual({ ok: true, text: 'こんにちは' });
    expect(validateGeneratedPhrase('こんにちは\nこんにちは', ja, 'Hello')).toMatchObject({ ok: false });
    expect(validateGeneratedPhrase('こんにちは\nKonnichiwa\nExtra', ja, 'Hello')).toMatchObject({ ok: false });
  });

  it('rejects empty answers, explanations, English echoes, wrong scripts, long text and channel markers', () => {
    expect(validateGeneratedPhrase('   ', es, 'Hello')).toMatchObject({ ok: false, reason: expect.stringContaining('empty') });
    expect(validateGeneratedPhrase('I cannot translate that.', es, 'Hello')).toMatchObject({ ok: false, reason: expect.stringContaining('explanation') });
    expect(validateGeneratedPhrase('Hello', es, 'Hello')).toMatchObject({ ok: false, reason: expect.stringContaining('repeated the English') });
    expect(validateGeneratedPhrase('Hello there', ja, 'Hello')).toMatchObject({ ok: false, reason: expect.stringContaining('not written in Japanese') });
    expect(validateGeneratedPhrase('x'.repeat(200), es, 'Hello')).toMatchObject({ ok: false, reason: expect.stringContaining('too long') });
    expect(validateGeneratedPhrase('<channel>thought', es, 'Hello')).toMatchObject({ ok: false, reason: expect.stringContaining('cannot be shown') });
    expect(validateGeneratedPhrase('<think>Hola</think>', es, 'Hello')).toMatchObject({ ok: false });
  });
});

describe('optional AI translation and local cache', () => {
  it('calls the model only when asked, validates, caches and reuses the cached phrase', async () => {
    const ask = jest.fn(async () => 'Hola');
    const first = await translatePhrase(' Hello ', es, { ask, now: 1000 });
    expect(first).toEqual({ ok: true, cached: false, phrase: { en: 'Hello', text: 'Hola' } });
    expect(ask).toHaveBeenCalledTimes(1);
    const [messages] = ask.mock.calls[0] as unknown as [Array<{ role: string; content: string }>];
    expect(messages[0].content).toContain('Spanish');
    expect(messages[1].content).toContain('Hello');
    expect(messages[0].content).toContain('ONLY the translation');
    expect(messages[0].content).not.toContain('pronunciation');

    const second = await translatePhrase('hello', es, { ask, now: 2000 });
    expect(second).toEqual({ ok: true, cached: true, phrase: { en: 'hello', text: 'Hola' } });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await listCachedPhrases('es-ES')).toEqual([{ english: 'Hello', text: 'Hola', at: 1000 }]);
  });

  it('asks for a pronunciation line only for non-Latin languages and caches both lines', async () => {
    const ask = jest.fn(async () => 'こんにちは\nKonnichiwa');
    const out = await translatePhrase('Hello', ja, { ask, now: 500 });
    expect(out).toEqual({ ok: true, cached: false, phrase: { en: 'Hello', text: 'こんにちは', roman: 'Konnichiwa' } });
    const [messages] = ask.mock.calls[0] as unknown as [Array<{ content: string }>];
    expect(messages[0].content).toContain('Japanese');
    expect(messages[0].content).toContain('Latin letters');
  });

  it('does not cache or show invalid output and explains why', async () => {
    const bad = jest.fn(async () => 'Sure! Here is the translation: Hola');
    const out = await translatePhrase('Hello', es, { ask: bad });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.message).toContain('not usable');
    expect(await listCachedPhrases('es-ES')).toEqual([]);
    const wrongScript = jest.fn(async () => 'Hola');
    const out2 = await translatePhrase('Hello', ja, { ask: wrongScript });
    expect(out2.ok).toBe(false);
    if (!out2.ok) expect(out2.message).toContain('not written in Japanese');
  });

  it('reports model errors and empty or too long input honestly, without calling the model', async () => {
    const ask = jest.fn(async () => { throw new Error('model not loaded'); });
    const failed = await translatePhrase('Hello', es, { ask });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.message).toContain('Could not translate');
      expect(failed.message).toContain('Choose a model');
    }
    const none = jest.fn(async () => 'Hola');
    expect(await translatePhrase('   ', es, { ask: none })).toMatchObject({ ok: false });
    expect(await translatePhrase('a'.repeat(161), es, { ask: none })).toMatchObject({ ok: false, message: expect.stringContaining('under 160') });
    expect(none).not.toHaveBeenCalled();
  });

  it('keeps only this language when clearing, drops corrupt cache data and caps the cache size', async () => {
    const ask = jest.fn(async (messages: Array<{ content: string }>) => (messages[0].content.includes('Japanese') ? 'こんにちは' : 'Hola'));
    await translatePhrase('Hello', es, { ask, now: 1 });
    await translatePhrase('Hello', ja, { ask, now: 2 });
    await clearCachedPhrases('es-ES');
    expect(await listCachedPhrases('es-ES')).toEqual([]);
    expect(await listCachedPhrases('ja-JP')).toHaveLength(1);

    await AsyncStorage.setItem(PHRASE_CACHE_KEY, '{not json');
    expect(await listCachedPhrases('es-ES')).toEqual([]);
    await AsyncStorage.setItem(PHRASE_CACHE_KEY, JSON.stringify({ version: 1, entries: {
      'es-ES|bad': { lang: 'es-ES', en: 'Bad', text: '', at: 1 },
      'es-ES|good': { lang: 'es-ES', en: 'Good', text: 'Bien', at: 5, roman: 7 },
      'es-ES|ok': { lang: 'es-ES', en: 'Ok', text: 'Vale', at: 4 },
    } }));
    expect(await listCachedPhrases('es-ES')).toEqual([{ english: 'Ok', text: 'Vale', at: 4 }]);

    const many: Record<string, unknown> = {};
    for (let i = 0; i < 205; i++) many[`es-ES|p${i}`] = { lang: 'es-ES', en: `p${i}`, text: 'Hola', at: i };
    await AsyncStorage.setItem(PHRASE_CACHE_KEY, JSON.stringify({ version: 1, entries: many }));
    await translatePhrase('Newest', es, { ask: async () => 'Nuevo', now: 9999 });
    const raw = JSON.parse((await AsyncStorage.getItem(PHRASE_CACHE_KEY)) ?? '{}') as { entries: Record<string, unknown> };
    expect(Object.keys(raw.entries)).toHaveLength(200);
    expect(raw.entries['es-ES|newest']).toBeDefined();
    expect(raw.entries['es-ES|p0']).toBeUndefined();
  });
});
