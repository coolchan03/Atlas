import { emptyPipeline, startStage, finishStage, nextStage, type BookPipeline, type StageMove } from '../../../src/writing/bookPipeline';

const after = (move: StageMove): BookPipeline => {
  if (!move.ok) throw new Error(move.reason);
  return move.pipeline;
};

describe('book pipeline', () => {
  it('refuses to start drafts before the outline is done', () => {
    expect(startStage(emptyPipeline(), 'drafts')).toEqual({
      ok: false,
      reason: 'drafts cannot start until outline is done',
    });
  });

  it('lets the next stage start once the one before it is done', () => {
    let p = after(startStage(emptyPipeline(), 'outline'));
    expect(startStage(p, 'briefs').ok).toBe(false);
    p = after(finishStage(p, 'outline'));
    expect(nextStage(p)).toBe('briefs');
    expect(startStage(p, 'briefs').ok).toBe(true);
  });
});
