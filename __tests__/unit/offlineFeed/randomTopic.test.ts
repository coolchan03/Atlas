import { pickRandomFeedTopic, RANDOM_FEED_TOPICS } from '../../../src/offlineFeed/feedService';

describe('random feed topic', () => {
  it('picks the first and last themes at the ends of the range', () => {
    expect(pickRandomFeedTopic(() => 0)).toBe(RANDOM_FEED_TOPICS[0]);
    expect(pickRandomFeedTopic(() => 0.999999)).toBe(RANDOM_FEED_TOPICS[RANDOM_FEED_TOPICS.length - 1]);
  });

  it('always returns one of the listed themes', () => {
    for (let i = 0; i < 50; i++) expect(RANDOM_FEED_TOPICS).toContain(pickRandomFeedTopic());
  });
});
