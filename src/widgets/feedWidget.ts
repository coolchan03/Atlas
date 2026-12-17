/**
 * The home-screen widget for the offline feed: the newest feed's channels and post titles, and a tap that opens the feed screen
 * (atlas://app/feed). It is a second widget kind, so the next-up widget and this one never overwrite each other.
 * The native side (AtlasFeedWidgetProvider.kt) only receives the JSON built here.
 */
import { NativeModules } from 'react-native';
import { normalizeWidget, widgetJson, type WidgetContent } from './contract';
import { useOfflineFeedStore } from '../offlineFeed/feedStore';
import type { OfflineFeed } from '../offlineFeed/feedTypes';

const POSTS_SHOWN = 5;

/** The widget text for the newest feed: the theme as the title, then "channel: post title" per post. */
export function feedWidgetContent(feeds: OfflineFeed[]): WidgetContent {
  const newest = [...feeds].sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!newest) return normalizeWidget({ title: 'Offline feed', lines: ['No feed yet. Tap to start one.'] });
  const lines = newest.posts.slice(0, POSTS_SHOWN).map((p) => `${p.channel}: ${p.title}`);
  return normalizeWidget({ title: newest.topic || 'Offline feed', lines });
}

/** Hands the content to the native feed widget. True when the phone accepted it; false where there is no widget support. */
export async function pushFeedWidget(content: WidgetContent): Promise<boolean> {
  const module = NativeModules?.AtlasWidgets as { setFeedContent?: (json: string) => Promise<boolean> } | undefined;
  if (!module?.setFeedContent) return false;
  try {
    return await module.setFeedContent(widgetJson(content));
  } catch {
    return false; // the widget is a convenience: a failed redraw must not break the app
  }
}

let started = false;
/** Pushes the newest feed now and again whenever the feeds change. Safe to call more than once. */
export function startFeedWidget(): void {
  if (started) return;
  started = true;
  void pushFeedWidget(feedWidgetContent(useOfflineFeedStore.getState().feeds));
  useOfflineFeedStore.subscribe((st, prev) => {
    if (st.feeds !== prev.feeds) void pushFeedWidget(feedWidgetContent(st.feeds));
  });
}
