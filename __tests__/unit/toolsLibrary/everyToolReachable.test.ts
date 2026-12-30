/**
 * Every screen in the app must have a way in. Tool screens are listed in the Tools library, which the phone Tools tab,
 * the tablet rail and the Windows sidebar all open; the rest are named here with the place that opens them. A new screen
 * that is in neither fails this test, so a tool can't be left out of the library by accident.
 */
import fs from 'fs';
import path from 'path';
import { APP_UTILITIES } from '../../../src/toolsLibrary/appUtilities';
import { NAV_ITEMS } from '../../../src/utils/navBar';

const root = path.join(__dirname, '../../../src');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function stackRoutes(): string[] {
  const src = read('navigation/types.ts');
  const body = src.slice(src.indexOf('export type RootStackParamList = {'));
  const block = body.slice(0, body.indexOf('\n};'));
  return [...block.matchAll(/^ {2}([A-Z]\w+)\??:/gm)].map((m) => m[1]);
}

function registeredRoutes(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(f.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/registerScreen\(\{ *name: *'(\w+)'/g)) out.push(m[1]);
    }
  };
  walk(root);
  return out;
}

/** Screens that are not tools: where each one is opened from. */
const OPENED_ELSEWHERE: Record<string, string> = {
  Main: 'the app itself', Onboarding: 'first start', Chat: 'Chats', Search: 'Home and the command palette',
  ToolsLibrary: 'the Tools tab or sidebar item', PhoneDocuments: 'More on a phone', AtlasHub: 'Agents (the Atlas workspace)',
  Emergency: 'the emergency shortcut on every shell', Health: 'nothing (a reserved name with no screen)',
  // Settings pages
  About: 'Settings', AboutYou: 'Settings', Appearance: 'Settings', AssistantAccess: 'Settings', BackgroundSettings: 'Settings',
  Backup: 'Settings', BackupServers: 'Models hub (Failover and API keys tab)', DeviceInfo: 'Settings', SecuritySettings: 'Settings', StorageSettings: 'Settings', RemoteServers: 'Settings',
  Tools: 'Settings (which tools the model may use) and the library notes', ToolAudit: 'Settings', ModelSettings: 'Models', UsageDetails: 'Settings > Advanced', MarketResearchStarter: 'Settings > Advanced and the Market Research project',
  MyModels: 'Models', ModelDownload: 'Models', ModelTest: 'Models', ModelHub: 'Settings (Models hub) and the Models entry',
  // Detail screens, opened from the screen that lists them
  AgentEdit: 'Agents', ProjectDetail: 'Projects', ProjectEdit: 'Projects', ProjectDocument: 'a project', ProjectChats: 'a project',
  KnowledgeBase: 'a project', Practice: 'a project', Study: 'a project', Lesson: 'Learn a language', LessonCards: 'a lesson',
  Listening: 'Learn a language', TopicBoard: 'Learn a topic', TopicSquare: 'Learn a topic', VacationGame: 'Trip phrase planner',
  CpaExam: 'CPA exam preparation', AccountingImport: 'Multi-step helpers (the accountant job)', BriefingPaper: 'Daily briefing',
  RecordingDetail: 'Recorder', TeamDetail: 'Teams', DocumentPreview: 'a chat or file', CodePreview: 'a code block',
  Widget: 'any tool', Compose: 'a chat (compose request)', Share: 'sharing into the app', Call: 'Voice call settings and a chat',
  HowTo: 'How-to steps in GitHub (it forwards there)',
  McpServers: 'Settings (MCP tool servers) and a hint on the Tools screen', Help: 'Settings (Help and privacy)', Outreach: 'Business projects (Sales outreach)',
  QualityChecklist: 'Help, Self-check, or About (ten taps on the version)',
  // Tools that moved inside a combined workspace screen; their old routes still open for saved links.
  MyPractice: 'Business projects (My practice)', PdfForms: 'Documents & data', Presentations: 'Documents & data', Database: 'Documents & data',
  CodeSandbox: 'Code workspace', CodingRules: 'Code workspace', CanvasWidget: 'Widgets workspace', WidgetDesigner: 'Widgets workspace',
  WidgetStudio: 'Widgets workspace', CodeWorkspace: 'Code workspace', DocumentsWorkspace: 'Documents & data',
  Learning: 'Learning & memory hub (Learning history tab)', TeachList: 'Learning & memory hub (Teach the AI tab)',
  Knowledge: 'Knowledge & Library hub (Knowledge base tab)', OfflineLibrary: 'Knowledge & Library hub (Offline library tab)',
  FolderHelper: 'Files & Folders hub (Folder helper tab)', Statistics: 'Statistics and Hypothesis Lab (its Regression tab)',
  Crossword: 'a Learn a language unit (needs the unit)', WordSearch: 'a Learn a language unit (needs the unit)',
};

describe('every screen has a way in', () => {
  const library = new Set(APP_UTILITIES.map((u) => u.route));
  const all = [...new Set([...stackRoutes(), ...registeredRoutes()])];

  it('finds the app routes', () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all).toEqual(expect.arrayContaining(['Recorder', 'MusicStudio', 'Compass']));
  });

  it('lists each tool screen in the Tools library, or names where it opens from', () => {
    const missing = all.filter((r) => !library.has(r) && !OPENED_ELSEWHERE[r]);
    expect(missing).toEqual([]);
  });

  it('lists only screens that exist, each once', () => {
    const routes = new Set(all);
    expect(APP_UTILITIES.filter((u) => !routes.has(u.route)).map((u) => u.route)).toEqual([]);
    expect(library.size).toBe(APP_UTILITIES.length);
  });

  it('lists only screens that open with nothing passed in', () => {
    const types = read('navigation/types.ts');
    const needsParams = APP_UTILITIES.map((u) => u.route).filter((r) => {
      const m = new RegExp(`\\b${r}\\??: ([^;]+);`).exec(types);
      return m && !/undefined/.test(m[1]) && /[{,]\s*\w+:/.test(m[1]);
    });
    expect(needsParams).toEqual([]);
  });

  it('the Tools destination opens the library on every shell', () => {
    const tools = NAV_ITEMS.find((i) => i.id === 'tools')!;
    expect(tools.target).toBe('ToolsLibrary');
    expect(read('phone/ToolsTabScreen.tsx')).toContain('ToolsLibraryScreen');
  });
});
