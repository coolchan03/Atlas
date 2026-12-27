/**
 * Knowledge & Library hub: the existing knowledge base (documents, experts, findings, import and export) and the
 * offline library (Kiwix .zim files and add-ons) in one screen. Both reuse their original screens and stores.
 */
import React from 'react';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { KnowledgeScreen } from '../knowledge/KnowledgeScreen';
import { OfflineLibraryScreen } from '../screens/OfflineLibraryScreen';

/** Tabs of the Knowledge & Library hub. Exported so tests and the hub agree on the tab order. */
export const knowledgeLibraryTabs = (): HubTab[] => [
  { id: 'knowledge', label: 'Knowledge base', icon: 'archive', render: () => <KnowledgeScreen embedded /> },
  { id: 'library', label: 'Offline library', icon: 'book-open', render: () => <OfflineLibraryScreen embedded /> },
];

export const KnowledgeLibraryHubScreen: React.FC = () => (
  <HubScreen title="Knowledge & Library" testID="knowledge-library-hub" tabs={knowledgeLibraryTabs()} />
);
