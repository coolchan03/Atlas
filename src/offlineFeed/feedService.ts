import type { FeedComment, FeedPost, OfflineFeed, TextGenerator } from './feedTypes';

/** Prompt asking the model for a JSON array of channels, posts and comments. */
export function buildFeedPrompt(topic: string, channels = 3, postsEach = 2): string {
  return [
    `Invent ${channels} channels about "${topic}", each with ${postsEach} posts.`,
    'Each post has a channel, an invented author handle, a title, a short body, and 1-2 comments.',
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
export async function generateOfflineFeed(topic: string, generate: TextGenerator, now = Date.now()): Promise<OfflineFeed | null> {
  const cleanTopic = topic.trim().slice(0, 80);
  if (!cleanTopic) return null;
  const id = `feed-${now}`;
  const posts = parseFeedPosts(await generate(buildFeedPrompt(cleanTopic)), id);
  if (!posts.length) return null;
  return { id, topic: cleanTopic, createdAt: now, posts };
}
