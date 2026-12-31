import { pickRandomFeedTopic } from './feedService';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useTheme } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { completeSmallTask } from '../services/engines';
import { generateOfflineFeed } from './feedService';
import { pickCast, SUBREDDITS } from './cast';
import { useOfflineFeedStore } from './feedStore';
import { OfflineFeedView } from './OfflineFeedView';
import type { OfflineFeed } from './feedTypes';
import { logIgnored } from '../utils/logIgnored';
import { ICON_BUTTON } from '../constants/touch';

const BUSY = 'The model is busy with a chat answer. Try the feed again when it finishes.';

/** Offline feed: the on-device model invents channels and posts on a theme the user names. Every post is labelled as generated. */
export const OfflineFeedScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const feeds = useOfflineFeedStore((s) => s.feeds);
  const addFeed = useOfflineFeedStore((s) => s.addFeed);
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<OfflineFeed | null>(null);
  const [search, setSearch] = useState('');
  const { colors } = useTheme();

  const generate = async (theme = topic) => {
    setBusy(true);
    setError(null);
    try {
      const feed = await generateOfflineFeed(theme, (prompt) => completeSmallTask([{ id: `feed-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY), { cast: pickCast(5) });
      if (!feed) setError('The model did not return a usable feed. Try another theme.');
      else { addFeed(feed); setOpen(feed); }
    } catch (e) {
      setError(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  };

  /** The search box: what was typed (with any leading r/ taken off) becomes the theme of a new feed. */
  const jump = (text: string) => {
    const theme = text.trim().replace(/^\/?r\//i, '').trim();
    if (!theme || busy) return;
    setSearch('');
    generate(theme).catch(logIgnored('feed search'));
  };

  if (open) {
    return (
      <SafeAreaView style={styles.fill} edges={['top']}>
        <ScreenHeader title="Offline feed" onBack={() => setOpen(null)} />
        {/* A search that finds nothing real: what is typed becomes the new theme, and the model writes a fresh feed for it. */}
        <View style={styles.searchRow}>
          <Icon name="search" size={16} color={colors.textSecondary} />
          <TextInput
            value={search} onChangeText={setSearch} placeholder="Search or jump to r/anything" placeholderTextColor={colors.textSecondary}
            style={styles.searchInput} accessibilityLabel="Search the feed" returnKeyType="search" editable={!busy}
            onSubmitEditing={() => jump(search)} testID="feed-search"
          />
          {busy ? <ActivityIndicator /> : (
            <TouchableOpacity style={ICON_BUTTON} onPress={() => jump(pickRandomFeedTopic())} accessibilityRole="button" accessibilityLabel="Jump to a random subreddit" testID="feed-search-random">
              <Icon name="shuffle" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        {!!error && <Text style={styles.error} testID="feed-error">{error}</Text>}
        <OfflineFeedView feed={open} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Offline feed" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} testID="offline-feed-screen">
        <Text style={styles.hint}>Name a theme. The model invents channels, people and posts about it. Nothing is fetched and nothing is real.</Text>
        <Button
          title={busy ? 'Writing…' : 'Start a random feed'}
          disabled={busy}
          onPress={() => { void generate(SUBREDDITS[Math.floor(Math.random() * SUBREDDITS.length)]); }}
          testID="offline-feed-random"
        />
        <Text style={styles.hint}>Or start with a random invented community and a new invented cast of people.</Text>
        <TextInput
          value={topic}
          onChangeText={setTopic}
          placeholder="A theme, such as sourdough baking"
          style={styles.input}
          accessibilityLabel="Feed theme"
          testID="feed-topic"
        />
        <Button title="Generate feed" onPress={() => generate().catch(logIgnored('generate feed'))} disabled={busy || !topic.trim()} testID="feed-generate" />
        <Button title="Random feed" onPress={() => generate(pickRandomFeedTopic()).catch(logIgnored('random feed'))} disabled={busy} testID="feed-random" />
        {busy && <View style={styles.row}><ActivityIndicator /><Text style={styles.hint}>Writing the feed. This can take a minute.</Text></View>}
        {!!error && <Text style={styles.error} testID="feed-error">{error}</Text>}
        {feeds.map((f) => (
          <TouchableOpacity key={f.id} onPress={() => setOpen(f)} style={styles.item} testID={`feed-item-${f.id}`} accessibilityRole="button">
            <Text style={styles.text}>{f.topic}</Text>
            <Text style={styles.hint}>{`${f.posts.length} posts`}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md },
  searchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, marginHorizontal: SPACING.lg, marginVertical: SPACING.sm, paddingHorizontal: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  searchInput: { ...TYPOGRAPHY.body, color: colors.text, flex: 1, paddingVertical: SPACING.sm },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  item: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
});
