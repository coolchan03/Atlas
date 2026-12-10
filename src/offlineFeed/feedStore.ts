import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OfflineFeed } from './feedTypes';

interface FeedState {
  feeds: OfflineFeed[];
  addFeed: (feed: OfflineFeed) => void;
  removeFeed: (id: string) => void;
}

/** Saved offline feeds. Reading and writing only; generation lives in feedService. */
export const useOfflineFeedStore = create<FeedState>()(
  persist(
    (set) => ({
      feeds: [],
      addFeed: (feed) => set((s) => ({ feeds: [feed, ...s.feeds.filter((f) => f.id !== feed.id)] })),
      removeFeed: (id) => set((s) => ({ feeds: s.feeds.filter((f) => f.id !== id) })),
    }),
    { name: 'atlas-offline-feeds', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
