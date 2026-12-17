/**
 * Routes that, on tablets and unfolded foldables, can have a second resource open beside them: a document beside a table,
 * code beside its output, the assistant beside a document, a chat beside its files. On phones each is exactly its screen.
 */
import type React from 'react';
import { KnowledgeBaseScreen, ProjectDocumentScreen, DocumentPreviewScreen } from '../screens';
import { TaskCenterScreen } from '../tasks/TaskCenterScreen';
import { DatabaseScreen } from '../database/DatabaseScreen';
import { CodeSandboxScreen } from '../screens/CodeSandboxScreen';
import { CodePreviewScreen } from '../components/CodePreviewScreen';
import { ArtifactsScreen } from '../screens/ArtifactsScreen';
import { FieldCalcScreen } from '../screens/FieldCalcScreen';
import { TabletChatRoute, withBeside } from './TabletChatRoute';

const wrap = (screen: unknown, name: string) => withBeside(screen as React.ComponentType<any>, name);

export const BESIDE = {
  Database: wrap(DatabaseScreen, 'database'),
  CodeSandbox: wrap(CodeSandboxScreen, 'codeSandbox'),
  CodePreview: wrap(CodePreviewScreen, 'codePreview'),
  KnowledgeBase: wrap(KnowledgeBaseScreen, 'knowledgeBase'),
  ProjectDocument: wrap(ProjectDocumentScreen, 'projectDocument'),
  Artifacts: wrap(ArtifactsScreen, 'artifacts'),
  DocumentPreview: wrap(DocumentPreviewScreen, 'documentPreview'),
  TaskCenter: wrap(TaskCenterScreen, 'taskCenter'),
  FieldCalc: wrap(FieldCalcScreen, 'fieldCalc'),
};

export { TabletChatRoute };
