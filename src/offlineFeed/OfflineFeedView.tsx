import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING , FONT_SIZE } from '../constants';
import type { FeedPost, OfflineFeed } from './feedTypes';
import { GENERATED_LABEL } from './feedTypes';
import type { CastMember } from './cast';

interface Props {
  feed: OfflineFeed;
}

/** Browses one saved offline feed. Every post carries the generated label. */
export const OfflineFeedView: React.FC<Props> = ({ feed }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <ScrollView testID="offline-feed">
      <Text style={styles.topic}>{feed.topic}</Text>
      <Text style={styles.fictionNote} testID="feed-fiction-banner">All channels, people and posts in this feed are invented fiction.</Text>
      {feed.cast?.length ? <CastWidget cast={feed.cast} styles={styles} /> : null}
      {feed.posts.map((post) => (
        <PostCard key={post.id} post={post} styles={styles} />
      ))}
    </ScrollView>
  );
};

type Styles = ReturnType<typeof createStyles>;

/** The invented people behind a feed: one row per person, with their subreddit, personality, style and goal. */
const CastWidget: React.FC<{ cast: CastMember[]; styles: Styles }> = ({ cast, styles }) => (
  <View style={styles.card} testID="feed-cast">
    <Text style={styles.meta}>Invented people in this feed</Text>
    {cast.map((m) => (
      <Text key={m.handle} style={styles.body} testID={`feed-cast-${m.handle}`}>
        {`${m.handle} · ${m.subreddit} · ${m.personality} · ${m.interaction} · ${m.goal}`}
      </Text>
    ))}
  </View>
);

const PostCard: React.FC<{ post: FeedPost; styles: Styles }> = ({ post, styles }) => (
  <View style={styles.card} testID={`feed-post-${post.id}`}>
    <Text style={styles.meta}>{`${post.channel} · ${post.author}`}</Text>
    <Text style={styles.title}>{post.title}</Text>
    <Text style={styles.body}>{post.body}</Text>
    {post.comments.map((c, i) => (
      <View key={`${post.id}-c${i}`} style={styles.comment}>
        <Text style={styles.meta}>{c.author}</Text>
        <Text style={styles.body}>{c.body}</Text>
      </View>
    ))}
    {post.generated && <Text style={styles.generated} testID="feed-generated-label">{GENERATED_LABEL}</Text>}
  </View>
);

const createStyles = (colors: ThemeColors) => ({
  topic: { fontSize: FONT_SIZE.title, fontWeight: '400' as const, color: colors.text, padding: SPACING.lg, paddingBottom: SPACING.xs },
  fictionNote: { fontSize: FONT_SIZE.small, color: colors.textSecondary, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.md },
  card: { backgroundColor: colors.surface, padding: SPACING.lg, marginHorizontal: SPACING.lg, marginBottom: SPACING.md, borderRadius: 8 },
  meta: { fontSize: FONT_SIZE.small, color: colors.textSecondary },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' as const, color: colors.text, marginTop: SPACING.xs },
  body: { fontSize: FONT_SIZE.body, color: colors.text, marginTop: SPACING.xs },
  comment: { marginTop: SPACING.md, paddingLeft: SPACING.md, borderLeftWidth: 1, borderLeftColor: colors.border },
  generated: { fontSize: FONT_SIZE.small, color: colors.textSecondary, marginTop: SPACING.md, fontStyle: 'italic' as const },
});
