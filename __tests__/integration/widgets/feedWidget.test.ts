import { feedWidgetContent, pushFeedWidget } from '../../../src/widgets/feedWidget';
import type { OfflineFeed } from '../../../src/offlineFeed/feedTypes';

const post = (n: number) => ({ id: `p${n}`, channel: `r/place${n}`, author: 'someone', title: `Post number ${n}`, body: 'text', comments: [], generated: true as const });
const feed = (id: string, createdAt: number, topic: string, posts = 3): OfflineFeed => ({ id, topic, createdAt, posts: Array.from({ length: posts }, (_, i) => post(i + 1)) });

describe('offline feed widget', () => {
  it('shows the newest feed: its theme and a channel and title per post, at most five', () => {
    const content = feedWidgetContent([feed('old', 1, 'Old theme'), feed('new', 9, 'Gardening disputes', 8)]);
    expect(content.title).toBe('Gardening disputes');
    expect(content.lines).toHaveLength(5);
    expect(content.lines[0]).toBe('r/place1: Post number 1');
  });

  it('invites the person to start one when there is no feed yet', () => {
    const content = feedWidgetContent([]);
    expect(content.title).toBe('Offline feed');
    expect(content.lines[0]).toMatch(/Tap to start/);
  });

  it('does nothing and reports false where the phone has no widget support', async () => {
    expect(await pushFeedWidget({ title: 'x', lines: [] })).toBe(false);
  });
});
