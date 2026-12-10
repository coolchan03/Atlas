import { whyAnswer, hasWhyAnswer } from '../../src/study/whyReply';

it('collects what a reply was written from, for the sheet', () => {
  const sources = [{ title: 'Guide (part 1)', quote: 'abc', verified: true }];
  const a = whyAnswer({ gpu: true, gpuBackend: 'Metal', gpuLayers: 20, modelName: 'Gemma 4', lessonsUsed: ['General', 'Tax'], routedToolNames: ['web_search'], truncated: true } as any, sources);
  expect(a).toEqual({ model: 'Gemma 4', memories: ['General', 'Tax'], sources, tools: ['web_search'], settings: ['Backend: Metal, 20 layers on the GPU'], cutOff: true });
  expect(hasWhyAnswer(a)).toBe(true);
});
it('has nothing to show when nothing was recorded', () => {
  const a = whyAnswer(undefined, []);
  expect(hasWhyAnswer(a)).toBe(false);
  expect(hasWhyAnswer(whyAnswer({ gpu: false } as any, []))).toBe(true);
});
