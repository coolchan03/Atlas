/** A slow reader gets shorter source blocks per story; a fast or unmeasured one keeps everything. */
import { fitSources } from '../../../src/study/fitSources';

const src = (n: number, chars: number) => Array.from({ length: n }, (_, i) => ({ text: 'x'.repeat(chars), n: i }));

it('keeps everything when the speed is unknown or fast', () => {
  expect(fitSources(src(3, 2000), 0)).toHaveLength(3);
  expect(fitSources(src(3, 2000), 200)).toHaveLength(3); // 200 tok/s reads ~14,400 chars in 20 s
});

it('cuts to what a 15 tok/s reader takes in 20 s, whole sources first, never under 800 characters', () => {
  const cut = fitSources(src(5, 600), 15); // room = 1080
  expect(cut).toHaveLength(1);
  expect(fitSources(src(2, 3000), 15)[0].text.length).toBe(1080);
  expect(fitSources(src(2, 3000), 1)[0].text.length).toBe(800);
});
