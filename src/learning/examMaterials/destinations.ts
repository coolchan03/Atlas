/** Links from Exam materials to the existing study engines and to a project's own documents. Pure data. */
import type { UserDocument } from './suggestions';

export interface ExamMaterialLink {
  id: string;
  title: string;
  description: string;
  icon: string;
  screen: string;
  params?: object;
}

/** Existing screens only; this module never copies their engines or stores. */
export function studyDestinations(projectId?: string): ExamMaterialLink[] {
  return [
    { id: 'planner', title: 'Study planner', description: 'Plan study days and tasks', icon: 'calendar', screen: 'Planner' },
    { id: 'exam-prep', title: 'Exam prep', description: 'Professional exam outlines, topics and checklists', icon: 'award', screen: 'CpaPrep' },
    { id: 'practice', title: 'Practice questions', description: 'Practice sets, flashcards and mock exams from your own material', icon: 'clipboard', screen: 'Practice', params: { projectId: projectId ?? '' } },
    { id: 'teach', title: 'Teach the AI', description: 'Teach a subject and read what it learned', icon: 'book-open', screen: 'TeachList' },
    { id: 'teach-back', title: 'Teach-back', description: 'Explain a topic back and get a check', icon: 'refresh-cw', screen: 'TeachBack' },
    { id: 'ask-notes', title: 'Ask your notes', description: 'Answers with quotes from your notes', icon: 'help-circle', screen: 'AskNotes' },
    { id: 'documents', title: 'Documents & data', description: 'Files, versions and editors', icon: 'file-text', screen: 'DocumentsWorkspace' },
    { id: 'knowledge', title: 'Knowledge & Library', description: 'Project knowledge bases and offline books', icon: 'database', screen: 'KnowledgeLibrary' },
    { id: 'files', title: 'Files & Folders', description: 'The shared file library', icon: 'folder', screen: 'FilesFolders' },
  ];
}

/** Where to open the imported document's project knowledge base. */
export function userDocumentRoute(document: Pick<UserDocument, 'projectId'>): { screen: 'KnowledgeBase'; params: { projectId: string } } {
  return { screen: 'KnowledgeBase', params: { projectId: document.projectId } };
}

/** Plain reference line for an imported document, used in lists and tests. */
export function userDocumentCitation(document: Pick<UserDocument, 'title' | 'projectName'>): string {
  return `Your imported document: ${document.title} (project: ${document.projectName})`;
}
