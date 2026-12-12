/** A generated offline social feed. Every item is invented by the on-device model. */
export interface FeedComment {
  author: string;
  body: string;
}

export interface FeedPost {
  id: string;
  channel: string;
  author: string;
  title: string;
  body: string;
  comments: FeedComment[];
  /** Always true. The UI reads it to show the generated label. */
  generated: true;
}

export interface OfflineFeed {
  id: string;
  topic: string;
  createdAt: number;
  posts: FeedPost[];
  /** The invented people who wrote the posts, when the feed was made with a cast. */
  cast?: import('./cast').CastMember[];
}

/** Text in, text out. The feed service depends on this, not on a concrete model. */
export type TextGenerator = (prompt: string) => Promise<string>;

export const GENERATED_LABEL = 'Generated fiction. Not a real post or a real person.';
