import type { FeedComment, FeedPost, OfflineFeed, TextGenerator } from './feedTypes';
import { describeMember, type CastMember } from './cast';

/** Prompt asking the model for a JSON array of channels, posts and comments. */
export interface FeedOptions { cast?: CastMember[]; now?: number }

export function buildFeedPrompt(topic: string, options: { cast?: CastMember[] } = {}): string {
  const cast = options.cast ?? [];
  const channels = 3;
  const postsEach = 2;
  const people = cast.length ? [`Write each post by one of these invented people, in their voice:`, ...cast.map((m) => `- ${describeMember(m)}`)] : [];
  return [
    `Invent ${channels} channels about "${topic}", each with ${postsEach} posts.`,
    ...people,
    'Each post has a channel, an invented author handle, a title, a short body, and 1-2 comments.',
    'Make comments read like a real thread: some agree, some reply to each other by name, and now and then two people argue or fight about the post. Keep the fights short and in character, never cruel to a real person.',
    'Everything is fiction. Do not use real people, real companies or real posts.',
    'Reply with only a JSON array: [{"channel","author","title","body","comments":[{"author","body"}]}]',
  ].join('\n');
}

const asText = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function toComments(raw: unknown): FeedComment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => ({ author: asText(c?.author, 40), body: asText(c?.body, 400) }))
    .filter((c) => c.body.length > 0)
    .slice(0, 3);
}

/** Pulls the first JSON array out of model text and keeps only well-formed posts. */
export function parseFeedPosts(raw: string, idPrefix: string): FeedPost[] {
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let items: unknown;
  try {
    items = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(items)) return [];
  const posts: FeedPost[] = [];
  items.forEach((item: any, i) => {
    const title = asText(item?.title, 160);
    const body = asText(item?.body, 1200);
    if (!title || !body) return;
    posts.push({
      id: `${idPrefix}-${i}`,
      channel: asText(item?.channel, 40) || 'general',
      author: asText(item?.author, 40) || 'anon',
      title,
      body,
      comments: toComments(item?.comments),
      generated: true,
    });
  });
  return posts;
}

/** Asks the model for a feed on a topic. Returns null when the model gave nothing usable. */
export async function generateOfflineFeed(topic: string, generate: TextGenerator, options: FeedOptions = {}): Promise<OfflineFeed | null> {
  const cleanTopic = topic.trim().slice(0, 80);
  if (!cleanTopic) return null;
  const now = options.now ?? Date.now();
  const cast = options.cast ?? [];
  const id = `feed-${now}`;
  const posts = parseFeedPosts(await generate(buildFeedPrompt(cleanTopic, { cast })), id);
  if (!posts.length) return null;
  return { id, topic: cleanTopic, createdAt: now, posts, cast };
}

/** Themes for a random feed. Each one is a different corner of everyday life, so a random run covers many subjects. */
export const RANDOM_FEED_TOPICS: readonly string[] = [
  'home repair and tools', 'houseplants and gardening', 'cooking on a budget', 'bread baking', 'bicycle commuting',
  'vintage cameras', 'board games', 'retro video games', 'birdwatching', 'hiking gear', 'local history', 'small-town news',
  'knitting and sewing', 'woodworking', 'amateur astronomy', 'learning a language', 'personal finance', 'job hunting',
  'remote work', 'dog training', 'cat behaviour', 'fishing', 'camping and survival', 'car maintenance', 'coffee brewing',
  'tea culture', 'classic novels', 'poetry', 'film photography', 'street food', 'music production', 'guitar practice',
  'sci-fi writing', 'mythology', 'puzzles and riddles', 'architecture', 'urban cycling', 'weather watching', 'beekeeping',
  'calligraphy', 'chess openings', 'thrift shopping', 'home brewing', 'moving house', 'first aid', 'trains and railways',
];

/** A theme for a random feed, picked evenly from the list. `random` returns a number in [0, 1). */
export function pickRandomFeedTopic(random: () => number = Math.random): string {
  const index = Math.min(RANDOM_FEED_TOPICS.length - 1, Math.floor(random() * RANDOM_FEED_TOPICS.length));
  return RANDOM_FEED_TOPICS[index];
}
