/** Saved message bookmarks for conversation utilities. Uses the pure toggleBookmark rule. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { toggleBookmark, type MessageBookmark } from './conversationUtilities';

interface BookmarkState {
  bookmarks: MessageBookmark[];
  toggle: (bookmark: MessageBookmark) => boolean;
  isBookmarked: (conversationId: string, messageId: string) => boolean;
}

export const useMessageBookmarks = create<BookmarkState>()(persist((set, get) => ({
  bookmarks: [],
  toggle: (bookmark) => {
    const existed = get().bookmarks.some((b) => b.messageId === bookmark.messageId && b.conversationId === bookmark.conversationId);
    set((s) => ({ bookmarks: toggleBookmark(s.bookmarks, bookmark) }));
    return !existed;
  },
  isBookmarked: (conversationId, messageId) => get().bookmarks.some((b) => b.conversationId === conversationId && b.messageId === messageId),
}), {
  name: 'atlas-message-bookmarks',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ bookmarks: s.bookmarks }),
}));
