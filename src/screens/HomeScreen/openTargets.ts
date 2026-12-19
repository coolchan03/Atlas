/**
 * What an "Open a screen" home widget can open: the newer screens and the Roundtable rooms, each with a plain label.
 * One list, so the widget editor, the Home tiles and tests agree. Pure.
 */
import { CAREER_FORMATS } from '../../roundtable/careerFormats';

export interface OpenTarget { id: string; label: string; route: string; params?: Record<string, string>; icon: string; hint: string }

const SCREENS: OpenTarget[] = [
  { id: 'jobs', label: 'Job applications', route: 'Jobs', icon: 'briefcase', hint: 'Your applications, each with a company brief, tailored resume and cover letter' },
  { id: 'folder-helper', label: 'Folder helper', route: 'FolderHelper', icon: 'folder', hint: 'Ask about a folder of files, or tidy it up' },
  { id: 'quick-answer', label: 'Quick answer', route: 'QuickAnswer', icon: 'zap', hint: 'A short answer from the web, with sources' },
  { id: 'lookup', label: 'Look up a picture', route: 'LookUp', icon: 'crop', hint: 'Circle part of a picture to ask about it, or copy its text' },
  { id: 'documents-workspace', label: 'Documents', route: 'DocumentsWorkspace', icon: 'file-text', hint: 'Document editor, PDF forms, slide decks and the database browser' },
  { id: 'widgets', label: 'Widgets', route: 'WidgetStudio', icon: 'layout', hint: 'Make a home-screen widget or design one' },
  // Older saved widgets may still point at the separate tools; each opens the combined screen that now holds it.
  { id: 'canvas', label: 'Widgets', route: 'WidgetStudio', icon: 'layout', hint: 'Make a home-screen widget or design one' },
  { id: 'widget-designer', label: 'Widgets', route: 'WidgetStudio', icon: 'layout', hint: 'Make a home-screen widget or design one' },
  { id: 'pdf-forms', label: 'Documents', route: 'DocumentsWorkspace', icon: 'file-text', hint: 'Document editor, PDF forms, slide decks and the database browser' },
  { id: 'people', label: 'People', route: 'People', icon: 'users', hint: 'Who to keep in touch with and when' },
  { id: 'ontology', label: 'People, projects and places', route: 'Ontology', icon: 'share-2', hint: 'The map Atlantis keeps across chats' },
  { id: 'literature', label: 'Literature review', route: 'LiteratureReview', icon: 'book', hint: 'Papers for one review and what each is missing' },
  { id: 'roundtable', label: 'Roundtable', route: 'Roundtable', icon: 'message-circle', hint: 'Several AI roles talk a question through' },
  { id: 'resume-tools', label: 'Resume tools', route: 'ResumeTools', icon: 'file-text', hint: 'Upload, tailor and check a resume' },
  { id: 'schedule', label: 'Scheduled and overnight tasks', route: 'Schedule', icon: 'clock', hint: 'Tasks that run later, every day or overnight' },
  { id: 'code-workspace', label: 'Code workspace', route: 'CodeWorkspace', icon: 'code', hint: 'Code editor, sandbox, coding rules and GitHub steps' },
  { id: 'code-sandbox', label: 'Code workspace', route: 'CodeWorkspace', icon: 'terminal', hint: 'Code editor, sandbox, coding rules and GitHub steps' },
  { id: 'coding-rules', label: 'Code workspace', route: 'CodeWorkspace', icon: 'code', hint: 'Code editor, sandbox, coding rules and GitHub steps' },
  { id: 'github', label: 'GitHub', route: 'GitHub', icon: 'github', hint: 'Repos, issues and pull requests' },
  { id: 'browser', label: 'Browser', route: 'Browser', icon: 'globe', hint: 'Sign in to a site and watch what Atlantis does on it' },
  { id: 'skills', label: 'Skills', route: 'Skills', icon: 'zap', hint: 'Saved instructions the AI can follow' },
  { id: 'learning-path', label: 'Learning path', route: 'LearningPath', icon: 'map', hint: 'A week-by-week plan for a goal' },
];

/** Each Roundtable room as its own target, opened with that room already chosen. */
const ROOMS: OpenTarget[] = CAREER_FORMATS.map((f) => ({ id: `room-${f.id}`, label: f.label, route: 'Roundtable', params: { formatId: f.id }, icon: 'users', hint: f.blurb }));

export const OPEN_TARGETS: OpenTarget[] = [...SCREENS, ...ROOMS];
export const openTarget = (id: string | undefined): OpenTarget | undefined => OPEN_TARGETS.find((t) => t.id === id);
