/**
 * AI Learning & Memory hub: the existing AI learning history (Learning) and Teach the AI subject list (TeachList) in
 * one screen with two tabs. Both tabs are the original screens and share their existing stores, so nothing is copied.
 */
import React from 'react';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { LearningScreen } from '../screens/LearningScreen';
import { LearningListScreen } from '../screens/LearningListScreen';

/** Tabs of the AI Learning & Memory hub. Exported so tests and the hub agree on the tab order. */
export const learningMemoryTabs = (): HubTab[] => [
  { id: 'history', label: 'Learning history', icon: 'trending-up', render: () => <LearningScreen embedded /> },
  { id: 'teach', label: 'Teach the AI', icon: 'book-open', render: () => <LearningListScreen embedded /> },
];

export const LearningMemoryHubScreen: React.FC = () => (
  <HubScreen title="AI Learning & Memory" testID="learning-memory-hub" tabs={learningMemoryTabs()} />
);
