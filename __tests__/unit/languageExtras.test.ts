import { casualPrompt, parseCasual } from '../../src/language/casual';
import { cleanSituation, parseSituation, situationPrompt } from '../../src/language/situation';
import { levelGuide } from '../../src/language/teaching';
import { parseWordCam, wordCamPrompt } from '../../src/language/wordcam';

const level = levelGuide(2);
const P = (en: string, t: string) => ({ en, t, when: 'when needed' });

describe('situation lessons', () => {
  const good = JSON.stringify({
    title: 'Lost passport',
    phrases: [P('I lost my passport', 'Perdí mi pasaporte'), P('Where is the police station?', '¿Dónde está la comisaría?'), P('I need help', 'Necesito ayuda'), P('Can you call the embassy?', '¿Puede llamar a la embajada?'), P('It was stolen', 'Me lo robaron'), P('Thank you very much', 'Muchas gracias')],
    words: [{ en: 'passport', t: 'pasaporte' }, { en: 'embassy', t: 'embajada' }, { en: 'police', t: 'policía' }, { en: 'help', t: 'ayuda' }],
    exchange: [{ who: 'You', en: 'I lost my passport', t: 'Perdí mi pasaporte' }, { who: 'Them', en: 'When?', t: '¿Cuándo?' }],
    tips: ['Use usted with officials.'],
  });
  const o = { level, code: 'es-ES', situation: 'lost my passport', now: 5 };

  it('accepts a complete lesson and keeps its parts', () => {
    const l = parseSituation(good, o)!;
    expect(l).toMatchObject({ title: 'Lost passport', situation: 'lost my passport', createdAt: 5 });
    expect([l.phrases.length, l.words.length, l.exchange.length, l.tips.length]).toEqual([6, 4, 2, 1]);
    expect(l.phrases[0].when).toBe('when needed');
  });
  it('accepts JSON inside code fences and chatter', () => { expect(parseSituation(`Sure!\n\`\`\`json\n${good}\n\`\`\``, o)).not.toBeNull(); });
  it('refuses a lesson that was not translated, is too thin, or is not JSON', () => {
    const copied = JSON.parse(good); copied.phrases.forEach((p: any) => { p.t = p.en; });
    expect(parseSituation(JSON.stringify(copied), o)).toBeNull();
    const thin = JSON.parse(good); thin.words = thin.words.slice(0, 2);
    expect(parseSituation(JSON.stringify(thin), o)).toBeNull();
    expect(parseSituation('I cannot help with that', o)).toBeNull();
  });
  it('drops repeats, over-long phrases and a one-line "exchange"', () => {
    const d = JSON.parse(good);
    d.phrases.push(P('again', 'Necesito ayuda'), P('long', 'uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece')); d.exchange = [d.exchange[0]];
    const l = parseSituation(JSON.stringify(d), o)!;
    expect(l.phrases).toHaveLength(6);
    expect(l.exchange).toEqual([]);
  });
  it('does not repeat a phrase as a word, and asks for pronunciation only in other scripts', () => {
    const d = JSON.parse(good); d.words.push({ en: 'help', t: 'Necesito ayuda' });
    expect(parseSituation(JSON.stringify(d), o)!.words).toHaveLength(4);
    expect(situationPrompt({ language: 'Spanish', code: 'es-ES', level, situation: 'x y z', known: [] })[1].content).not.toContain('"r"');
    expect(situationPrompt({ language: 'Japanese', code: 'ja-JP', level, situation: 'x y z', known: [] })[1].content).toContain('"r"');
  });
  it('cleans what the learner typed', () => {
    expect(cleanSituation('  I   lost\nmy passport ')).toBe('I lost my passport');
    expect(cleanSituation('??')).toBeNull();
    expect(cleanSituation('ab')).toBeNull();
    expect(cleanSituation('x'.repeat(500))!.length).toBe(160);
  });
});

describe('casual talk', () => {
  const line = (speaker: string, t: string, en: string) => ({ speaker, t, en });
  const good = JSON.stringify({
    title: 'Plans for Friday', setting: 'In a cafe.',
    lines: [line('Sam', '¿Qué onda? ¿Qué haces el viernes?', 'What\'s up? What are you doing Friday?'), line('Alex', 'Nada, estoy libre. ¿Y tú?', 'Nothing, I\'m free. You?'), line('Sam', 'Vamos al cine, ¿te apuntas?', 'We\'re going to the movies, are you in?'), line('Alex', '¡Claro! Me parece genial.', 'Sure! Sounds great.'), line('Sam', 'Vale, quedamos a las ocho.', 'OK, we\'ll meet at eight.'), line('Alex', 'Perfecto, nos vemos.', 'Perfect, see you.')],
    slang: [{ t: '¿Qué onda?', meaning: 'What\'s up?', note: 'Very casual, common in Mexico.' }, { t: 'te apuntas', meaning: 'are you in', note: 'Casual, Spain.' }, { t: 'a hundred percent', meaning: 'made up', note: 'not in the text' }],
  });
  const o = { code: 'es-ES', topic: 'plans', level };

  it('keeps expressions that really appear, records the line, and drops invented ones', () => {
    const c = parseCasual(good, o)!;
    expect(c.slang.map((s) => [s.t, s.line])).toEqual([['¿Qué onda?', 0], ['te apuntas', 2]]);
    expect(c.lines).toHaveLength(6);
  });
  it('refuses a chat with one speaker, too few lines, or fewer than two real expressions', () => {
    const d = JSON.parse(good);
    expect(parseCasual(JSON.stringify({ ...d, lines: d.lines.map((l: any) => ({ ...l, speaker: 'Sam' })) }), o)).toBeNull();
    expect(parseCasual(JSON.stringify({ ...d, lines: d.lines.slice(0, 4) }), o)).toBeNull();
    expect(parseCasual(JSON.stringify({ ...d, slang: [d.slang[0], d.slang[2]] }), o)).toBeNull();
    expect(parseCasual('no', o)).toBeNull();
  });
  it('ignores case and punctuation when matching, and never lists the same expression twice', () => {
    const d = JSON.parse(good); d.slang = [d.slang[0], { ...d.slang[0], t: 'qué onda' }, d.slang[1]];
    expect(parseCasual(JSON.stringify(d), o)!.slang).toHaveLength(2);
  });
  it('asks for real, common expressions only', () => {
    expect(casualPrompt({ language: 'Spanish', code: 'es-ES', level, topic: '' })[0].content).toMatch(/Do not invent slang/);
  });
});

describe('Word Cam', () => {
  const raw = JSON.stringify({ items: [
    { en: 'cup', t: 'la taza', sentence: { t: 'La taza está caliente.', en: 'The cup is hot.' } },
    { en: 'book', t: 'el libro', sentence: { t: 'Me gusta leer.', en: 'I like to read.' } },
    { en: 'cup', t: 'la taza' }, { en: 'chair', t: 'chair' }, { en: 'lamp', t: 'la lámpara' },
  ] });
  it('keeps translated, different words, and a sentence only when it contains its word', () => {
    const found = parseWordCam(raw, 'es-ES');
    expect(found.map((f) => f.t)).toEqual(['la taza', 'el libro', 'la lámpara']);
    expect(found[0].sentence?.t).toBe('La taza está caliente.');
    expect(found[1].sentence).toBeUndefined(); // "Me gusta leer." does not use "libro"
  });
  it('is empty for nonsense, and cut to six', () => {
    expect(parseWordCam('I see a room', 'es-ES')).toEqual([]);
    const many = JSON.stringify({ items: Array.from({ length: 12 }, (_v, i) => ({ en: `thing${i}`, t: `cosa${i}` })) });
    expect(parseWordCam(many, 'es-ES')).toHaveLength(6);
  });
  it('asks only for what is visible, and for pronunciation only in other scripts', () => {
    expect(wordCamPrompt({ language: 'Spanish', code: 'es-ES', level })).toMatch(/Only name what you can really see/);
    expect(wordCamPrompt({ language: 'Japanese', code: 'ja-JP', level })).toContain('"r"');
  });
});

describe('saving words with an article', () => {
  it('knows "la taza" once it has been saved, but still takes a new word that shares "la"', () => {
    const { newWords, knownSet } = require('../../src/language/listening');
    const known = knownSet([{ t: 'la taza' }]);
    expect(newWords([{ t: 'la taza', en: 'the cup' }, { t: 'la lámpara', en: 'the lamp' }], known).map((w: any) => w.t)).toEqual(['la lámpara']);
  });
});
