/**
 * Documents & data in one screen: the file library (open files, preview versions and history), the document editor,
 * the CSV spreadsheet editor, Presentation Studio, PDF forms and the database browser (Windows only). Each tab is the
 * existing tool, so nothing is copied.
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
  { id: 'files', label: 'Files & versions', icon: 'folder', render: () => <EditorPane kind="files" /> },
  { id: 'document', label: 'Document editor', icon: 'edit-3', render: () => <EditorPane kind="document" /> },
  { id: 'sheet', label: 'CSV editor', icon: 'grid', render: () => <EditorPane kind="sheet" /> },
  { id: 'pdf', label: 'PDF forms', icon: 'file-text', render: () => <PdfFormScreen embedded /> },
  ...(withDatabase ? [{ id: 'database', label: 'Database', icon: 'database', render: () => <DatabaseScreen embedded /> }] : []),
];

export const DocumentsWorkspaceScreen: React.FC = () => (
  <HubScreen title="Documents & data" testID="documents-workspace" tabs={documentsTabs()} />
);

/** Documents & Data hub: the old Documents route and this route show the same tabs over the existing editors. */
export { DocumentsWorkspaceScreen as DocumentsDataHubScreen };
