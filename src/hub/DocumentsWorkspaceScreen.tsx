/**
 * Documents in one screen: Presentation Studio (PowerPoint and PDF decks), PDF forms, the document editor and the
 * database browser (Windows only). Each tab is the existing tool, so nothing is copied.
 */
import React from 'react';
import { HubScreen, type HubTab } from './HubScreen';
import { EditorPane } from './EditorPane';
import { PresentationScreen } from '../screens/PresentationScreen';
import { PdfFormScreen } from '../pdfForms/PdfFormScreen';
import { DatabaseScreen } from '../database/DatabaseScreen';
import { databaseBrowserAvailable } from '../database/dbClient';

export const documentsTabs = (withDatabase = databaseBrowserAvailable()): HubTab[] => [
  { id: 'slides', label: 'Presentations', icon: 'monitor', render: () => <PresentationScreen embedded /> },
  { id: 'pdf', label: 'PDF forms', icon: 'file-text', render: () => <PdfFormScreen embedded /> },
  { id: 'document', label: 'Document editor', icon: 'edit-3', render: () => <EditorPane kind="document" /> },
  ...(withDatabase ? [{ id: 'database', label: 'Database', icon: 'database', render: () => <DatabaseScreen embedded /> }] : []),
];

export const DocumentsWorkspaceScreen: React.FC = () => (
  <HubScreen title="Documents" testID="documents-workspace" tabs={documentsTabs()} />
);
