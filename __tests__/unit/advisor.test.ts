import { advise, fitOf, headroomNote, type ModelInfo } from '../../src/advisor/advise';

const GB = 1024 ** 3;
const m = (id: string, gb: number, extra: Partial<ModelInfo> = {}): ModelInfo => ({ id, name: id, fileSize: gb * GB, hasVision: false, ...extra });
const MODELS = [m('tiny-1b', 0.8), m('mid-4b', 2.6), m('big-8b', 5), m('huge-14b', 9), m('vision-4b', 3, { hasVision: true, mmProjSize: 0.6 * GB })];

describe('model advisor', () => {
  it('classifies the fit against the memory that can be spared', () => {
    expect(fitOf(3, 6)).toBe('comfortable');
    expect(fitOf(4.5, 6)).toBe('tight');
    expect(fitOf(6, 6)).toBe('too-big');
  });
  it('recommends the biggest model that fits comfortably for quality jobs, and says why', () => {
    const r = advise({ job: 'chat', models: MODELS, spareGB: 12 });
    expect(r.advice[0].model.id).toBe('big-8b'); // the 14B is too big for 12 GB spare; the 8B fits comfortably
    expect(r.advice[0].fit).toBe('comfortable');
    expect(r.advice[0].reason).toMatch(/Needs about .* GB of the 12\.0 GB you can spare\./);
    expect(r.advice[0].reason).toContain('of the 12.0 GB');
    const huge = r.advice.find((a) => a.model.id === 'huge-14b')!;
    expect(huge.fit).not.toBe('comfortable');
    expect(r.advice[r.advice.length - 1].fit).toBe('too-big');
  });
  it('recommends a small, fast model for quick answers', () => {
    expect(advise({ job: 'quick', models: MODELS, spareGB: 10 }).advice[0].model.id).toBe('tiny-1b');
  });
  it('needs more memory for long documents, so the same phone gets a smaller recommendation', () => {
    const chat = advise({ job: 'chat', models: MODELS, spareGB: 8 }).advice[0];
    const long = advise({ job: 'long', models: MODELS, spareGB: 8 }).advice.find((a) => a.model.id === chat.model.id)!;
    expect(long.needGB).toBeGreaterThan(chat.needGB);
  });
  it('only offers models with a vision file for pictures, and names the others', () => {
    const r = advise({ job: 'pictures', models: MODELS, spareGB: 10 });
    expect(r.advice.map((a) => a.model.id)).toEqual(['vision-4b']);
    expect(r.skipped).toContain('tiny-1b has no vision file');
    expect(r.advice[0].needGB).toBeGreaterThan(advise({ job: 'chat', models: [MODELS[4]], spareGB: 10 }).advice[0].needGB); // the picture file counts
  });
  it('says plainly when nothing fits, and when a bigger model would be worth having', () => {
    const none = advise({ job: 'chat', models: MODELS, spareGB: 1 });
    expect(none.advice.every((a) => a.fit === 'too-big')).toBe(true);
    expect(headroomNote([m('small', 1)], 12, 'writing')).toMatch(/room for a model of up to about/);
    expect(headroomNote(MODELS, 6, 'chat')).toBe('');
    expect(headroomNote([m('small', 1)], 12, 'quick')).toBe('');
    expect(advise({ job: 'chat', models: [], spareGB: 8 }).advice).toEqual([]);
  });
});
