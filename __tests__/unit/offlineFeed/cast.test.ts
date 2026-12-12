import { buildFeedPrompt } from '../../../src/offlineFeed/feedService';
import { pickCast, PERSONALITIES, INTERACTIONS, GOALS, SUBREDDITS } from '../../../src/offlineFeed/cast';

describe('feed cast', () => {
  it('gives every person a subreddit, personality, interaction and goal from the lists', () => {
    const cast = pickCast(6, () => 0.5);
    for (const m of cast) {
      expect(SUBREDDITS).toContain(m.subreddit);
      expect(PERSONALITIES).toContain(m.personality);
      expect(INTERACTIONS).toContain(m.interaction);
      expect(GOALS).toContain(m.goal);
    }
  });

  it('never repeats a handle within one cast', () => {
    const cast = pickCast(8);
    expect(new Set(cast.map((m) => m.handle)).size).toBe(cast.length);
  });

  it('puts the cast into the model prompt', () => {
    const cast = pickCast(2, () => 0);
    const prompt = buildFeedPrompt('bread', { cast });
    expect(prompt).toContain(cast[0].handle);
    expect(prompt).toContain(cast[0].personality);
  });
});

describe('feed comments', () => {
  it('asks for threads where people reply to each other and sometimes argue', () => {
    const prompt = buildFeedPrompt('bikes');
    expect(prompt).toMatch(/reply to each other/);
    expect(prompt).toMatch(/argue or fight/);
  });
});
