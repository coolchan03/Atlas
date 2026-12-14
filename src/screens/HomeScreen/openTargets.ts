/**
 * What an "Open a screen" home widget can open: the newer screens and the Roundtable rooms, each with a plain label.
 * One list, so the widget editor, the Home tiles and tests agree. Pure.
 */
import { CAREER_FORMATS } from '../../roundtable/careerFormats';

export interface OpenTarget { id: string; label: string; route: string; params?: Record<string, string>; icon: string; hint: string }

const SCREENS: OpenTarget[] = [
  { id: 'jobs', label: 'Job applications', route: 'Jobs', icon: 'briefcase', hint: 'Your applications, each with a company brief, tailored resume and cover letter' },
  { id: 'my-practice', label: 'My practice', route: 'MyPractice', icon: 'briefcase', hint: 'Clients, deadlines, logged time and invoices' },
  { id: 'folder-helper', label: 'Folder helper', route: 'FolderHelper', icon: 'folder', hint: 'Ask about a folder of files, or tidy it up' },
  { id: 'quick-answer', label: 'Quick answer', route: 'QuickAnswer', icon: 'zap', hint: 'A short answer from the web, with sources' },
  { id: 'lookup', label: 'Look up a picture', route: 'LookUp', icon: 'crop', hint: 'Circle part of a picture to ask about it, or copy its text' },
  { id: 'pdf-forms', label: 'PDF forms', route: 'PdfForms', icon: 'file-text', hint: 'Fill in a PDF form and save a filled copy' },
  { id: 'game-sheets', label: 'Game sheets', route: 'GameSheets', icon: 'hexagon', hint: 'Character sheets with a dice tray' },
  { id: 'canvas', label: 'Canvas widget designer', route: 'CanvasWidget', icon: 'layout', hint: 'Design a phone home-screen widget layer by layer' },
  { id: 'widget-designer', label: 'Simple widget designer', route: 'WidgetDesigner', icon: 'square', hint: 'Pick what the phone widget shows and its colors' },
  { id: 'people', label: 'People', route: 'People', icon: 'users', hint: 'Who to keep in touch with and when' },
  { id: 'ontology', label: 'People, projects and places', route: 'Ontology', icon: 'share-2', hint: 'The map Atlas keeps across chats' },
  { id: 'literature', label: 'Literature review', route: 'LiteratureReview', icon: 'book', hint: 'Papers for one review and what each is missing' },
  { id: 'how-to', label: 'How-to', route: 'HowTo', icon: 'help-circle', hint: 'Steps and commands, ready to copy' },
  { id: 'roundtable', label: 'Roundtable', route: 'Roundtable', icon: 'message-circle', hint: 'Several AI roles talk a question through' },
  { id: 'resume-tools', label: 'Resume tools', route: 'ResumeTools', icon: 'file-text', hint: 'Upload, tailor and check a resume' },
  { id: 'schedule', label: 'Scheduled and overnight tasks', route: 'Schedule', icon: 'clock', hint: 'Tasks that run later, every day or overnight' },
  { id: 'code-sandbox', label: 'Code sandbox', route: 'CodeSandbox', icon: 'terminal', hint: 'Write JavaScript and run it here' },
  { id: 'coding-rules', label: 'Coding rules', route: 'CodingRules', icon: 'code', hint: 'The rules every coding task follows' },
  { id: 'github', label: 'GitHub', route: 'GitHub', icon: 'github', hint: 'Repos, issues and pull requests' },
  { id: 'browser', label: 'Browser', route: 'Browser', icon: 'globe', hint: 'Sign in to a site and watch what Atlas does on it' },
  { id: 'skills', label: 'Skills', route: 'Skills', icon: 'zap', hint: 'Saved instructions the AI can follow' },
  { id: 'learning-path', label: 'Learning path', route: 'LearningPath', icon: 'map', hint: 'A week-by-week plan for a goal' },
];

/** Each Roundtable room as its own target, opened with that room already chosen. */
const ROOMS: OpenTarget[] = CAREER_FORMATS.map((f) => ({ id: `room-${f.id}`, label: f.label, route: 'Roundtable', params: { formatId: f.id }, icon: 'users', hint: f.blurb }));

export const OPEN_TARGETS: OpenTarget[] = [...SCREENS, ...ROOMS];
export const openTarget = (id: string | undefined): OpenTarget | undefined => OPEN_TARGETS.find((t) => t.id === id);
