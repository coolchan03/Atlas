/**
 * Registers the file workspace tools with the widget host: the document editor, the spreadsheet, the code editor and the
 * file library. Each works inline (a compact card in a chat, document, Home or project), in a workspace tab or pane, and on
 * its own screen, sharing one state per open file. Imported once at start (extraScreens.ts).
 */
import React from 'react';
import { Alert } from 'react-native';
import { registerWidget } from '../../widgets/host/registry';
import type { WidgetDefinition, WidgetViewProps } from '../../widgets/host/types';
import { editorFromAgent, makeRoomFor, newEditorState, openArtifact, startUnsavedFileSync, type EditorState } from '../editorSession';
import { DocumentEditor } from './DocumentEditor';
import { SpreadsheetEditor } from './SpreadsheetEditor';
import { CodeEditor } from './CodeEditor';
import { LibraryBrowser } from './LibraryBrowser';
import { showInstance } from './show';

export { showInstance };

export const DOCUMENT_EDITOR: WidgetDefinition<EditorState> = {
  id: 'document-editor',
  title: 'Document editor',
  description: 'Write and format documents and notes, with a readable preview, versions and Word export',
  icon: 'file-text',
  category: 'productivity',
  kind: 'widget',
  presentations: ['inline', 'workspace', 'standalone'],
  initialState: () => newEditorState('document'),
  component: DocumentEditor,
  agentInvokable: true,
  fromAgent: editorFromAgent('document'),
  beforeOpen: makeRoomFor,
};

export const SPREADSHEET: WidgetDefinition<EditorState> = {
  id: 'spreadsheet',
  title: 'Spreadsheet',
  description: 'Edit CSV tables cell by cell, with formulas, rows and columns, and a sum and average of the selection',
  icon: 'grid',
  category: 'productivity',
  kind: 'widget',
  presentations: ['inline', 'workspace', 'standalone'],
  initialState: () => newEditorState('sheet'),
  component: SpreadsheetEditor,
  agentInvokable: true,
  fromAgent: editorFromAgent('sheet'),
  beforeOpen: makeRoomFor,
};

export const CODE_EDITOR: WidgetDefinition<EditorState> = {
  id: 'code-editor',
  title: 'Code editor',
  description: 'Edit code files with find and replace, go to line, indenting, a numbered preview and versions you can compare',
  icon: 'code',
  category: 'coding',
  kind: 'widget',
  presentations: ['inline', 'workspace', 'standalone'],
  initialState: () => newEditorState('code'),
  component: CodeEditor,
  agentInvokable: true,
  fromAgent: editorFromAgent('code'),
  beforeOpen: makeRoomFor,
};

function LibraryWidget({ compact }: WidgetViewProps<Record<string, never>>) {
  return (
    <LibraryBrowser compact={compact} onOpen={showInstance}
      onOpenArtifact={(id) => { try { showInstance(openArtifact(id)); } catch (e) { Alert.alert('Cannot open', (e as Error).message); } }} />
  );
}

export const FILE_LIBRARY: WidgetDefinition<Record<string, never>> = {
  id: 'file-library',
  title: 'Files',
  description: 'Browse, search, open and organize your documents, spreadsheets and code files',
  icon: 'folder',
  category: 'files',
  kind: 'widget',
  presentations: ['inline', 'workspace', 'standalone'],
  initialState: () => ({}),
  component: LibraryWidget,
};

registerWidget(DOCUMENT_EDITOR);
registerWidget(SPREADSHEET);
registerWidget(CODE_EDITOR);
registerWidget(FILE_LIBRARY);

// Unsaved edits to library files are reported under their tab keys from the start.
startUnsavedFileSync();
