/** Choosing an old-console sound changes what the renderer produces, and leaving it goes back to the synthesiser. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

it('renders a tune on each console sound, each different from the built-in synthesiser', async () => {
  installNativeBoundary({ fs: true });
  const { renderMusic } = require('../../../src/music/composition');
  const { prepareInstruments } = require('../../../src/music/soundfontFiles');
  const { useMusicLibrary } = require('../../../src/music/library');
  const { CONSOLE_SOUNDS } = require('../../../src/music/consoleSounds');
  const score = { title: 't', bpm: 120, notes: [
    { pitch: 72, beat: 0, length: 1, gain: 0.5 }, { pitch: 40, beat: 0, length: 2, gain: 0.5, role: 'bass' },
    { pitch: 40, beat: 1, length: 0.5, gain: 0.5, role: 'perc' },
  ] };
  const render = async (sound: string | null): Promise<string> => {
    useMusicLibrary.getState().setConsole(sound);
    await prepareInstruments();
    return Array.from(renderMusic(score, { rate: 8000, seconds: 3 }).slice(0, 4000) as Int16Array).join(',');
  };
  const plain = await render(null);
  const heard = new Set([plain]);
  for (const console of CONSOLE_SOUNDS) {
    const wave = await render(console.id);
    expect(wave.split(',').some((v) => Math.abs(Number(v)) > 3000)).toBe(true);
    heard.add(wave);
  }
  expect(heard.size).toBe(CONSOLE_SOUNDS.length + 1);
  expect(await render(null)).toBe(plain);
});
