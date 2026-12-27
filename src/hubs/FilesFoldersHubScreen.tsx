/**
 * Files & Folders hub: the existing file library (the Files helper widget: browse, search, open and organize
 * documents, spreadsheets and code files) and the folder helper in one screen. Both reuse the original tools and
 * stores, so files picked or saved in one place are the same files everywhere.
 */
import React from 'react';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { EditorPane } from '../hub/EditorPane';
import { FolderHelperScreen } from '../folders/FolderHelperScreen';

/** Tabs of the Files & Folders hub. Exported so tests and the hub agree on the tab order. */
export const filesFoldersTabs = (): HubTab[] => [
  { id: 'files', label: 'Files', icon: 'folder', render: () => <EditorPane kind="files" /> },
  { id: 'folders', label: 'Folder helper', icon: 'folder-plus', render: () => <FolderHelperScreen embedded /> },
];

export const FilesFoldersHubScreen: React.FC = () => (
  <HubScreen title="Files & Folders" testID="files-folders-hub" tabs={filesFoldersTabs()} />
);
