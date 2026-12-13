/** The live values a designed widget can show. Each source says what the person must allow before it is read. */
import { useSchedule } from '../schedule/store';
import { useOfflineFeedStore } from '../offlineFeed/feedStore';
import { nextUpContent } from './nextUp';
import { feedWidgetContent } from './feedWidget';
import type { DataSource } from './design';

export const CUSTOM_SOURCES: DataSource[] = [
  { id: 'nextUp', label: 'Next scheduled tasks', needs: ['schedule'], read: async () => nextUpContent(useSchedule.getState().tasks, Date.now()).lines },
  { id: 'feedTopic', label: 'Offline feed theme', needs: [], read: async () => [feedWidgetContent(useOfflineFeedStore.getState().feeds).title] },
  { id: 'feedPosts', label: 'Offline feed posts', needs: [], read: async () => feedWidgetContent(useOfflineFeedStore.getState().feeds).lines },
  { id: 'today', label: "Today's date", needs: [], read: async () => [new Date().toDateString()] },
];
