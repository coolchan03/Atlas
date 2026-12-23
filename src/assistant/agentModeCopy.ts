/** Platform-aware words and tools for Agent mode: websites on phones, web search and files on the web build, the whole computer on Windows. */
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

/** Browser tools that need a WebView the agent can drive: the Android and Windows apps have one, the plain web build does not. */
export const BROWSER_TOOL_IDS: string[] = ['browse_open', 'browse_read', 'browse_click', 'browse_type', 'browse_scroll', 'browse_back', 'browse_resume', 'browse_key', 'browse_autofill'];

/** Calendar tools that need the phone calendar. The web and Windows builds can add an event as a file instead. */
export const PHONE_CALENDAR_TOOL_IDS: string[] = ['calendar_events', 'edit_calendar_event'];

/** Web tools plus the task tools that need no computer control: the part of Agent mode that works on every build. */
export const AGENT_MODE_WEB_TOOL_IDS: string[] = [
  ...BROWSER_TOOL_IDS, 'check_page',
  'web_search', 'read_url', 'deep_research', 'clipboard_copy', 'share_text',
  'add_calendar_event', 'draft_message', 'ask_person', 'queue_for_approval',
  'work_in_steps', 'step_plan', 'work_plan', 'goal', 'manage_document', 'list_files', 'read_tool_output', 'search_chats', 'save_link',
  'write_book', 'start_long_run', 'schedule_task', 'start_role', 'role_status', 'answer_role', 'stop_role', 'activate_skill', 'save_skill', 'delegate_task', 'get_current_datetime',
  'find_leads', 'x_search', 'list_checkpoints', 'checkpoint_diff', 'restore_checkpoint', 'export_trajectory', 'improve_skill',
];

/** True on every build that can use only websites and the web in Agent mode. Only the Windows app can work the whole computer. */
export const agentModeIsWebOnly = (target: BuildTarget = currentTarget()): boolean => target !== 'windows';

/** True only where a built-in WebView can be driven: the Android and Windows apps, never the plain web build (audit B02). */
export const browserAutomationAvailable = (target: BuildTarget = currentTarget()): boolean => target !== 'web';

/** Workflows that work instead of driving a page, listed on builds without a built-in browser. */
export function agentModeAlternatives(target: BuildTarget = currentTarget()): string[] {
  if (target === 'web') {
    return [
      'Search the web with web_search and read the results',
      'Read the text of a page from its link with read_url',
      'Run deep research that reads and compares several sources',
      'Save a link with save_link to read or cite it later',
    ];
  }
  return [
    'Open and use a site in the built-in Browser',
    'Search the web and read pages',
    'Run deep research that reads and compares several sources',
  ];
}

/** Plain limits of Agent mode on this build. Empty when nothing is missing. */
export function agentModeLimitations(target: BuildTarget = currentTarget()): string[] {
  if (target === 'web') {
    return [
      'This build cannot press buttons or fill in forms on a site: it has no built-in browser to drive. Use search, read page and deep research instead.',
      'Desktop screen and shell control need the Windows app.',
      'Phone calendar and sensor tools need the Android app.',
    ];
  }
  if (target === 'android') return ['Desktop screen, shell commands and desktop apps need the Windows app.'];
  return ['Phone calendar and sensor tools need the Android app.'];
}

/** The tools Agent mode adds on this build: web only on phones and the web build, the whole computer set on Windows. The plain web build leaves out browser tools it cannot drive. */
export function agentModeToolsFor(all: string[], target: BuildTarget = currentTarget()): string[] {
  const phoneOnly = (id: string): boolean => target !== 'android' && PHONE_CALENDAR_TOOL_IDS.includes(id);
  if (!agentModeIsWebOnly(target)) return all.filter((id) => !phoneOnly(id));
  const skipBrowser = target === 'web';
  return all.filter((id) => (AGENT_MODE_WEB_TOOL_IDS.includes(id) || (target === 'android' && PHONE_CALENDAR_TOOL_IDS.includes(id))) && !(skipBrowser && BROWSER_TOOL_IDS.includes(id)));
}

/** One-line summary for the Home card and tiles. */
export function agentModeSummary(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'Shelly works this computer and the web: screen, email (read, summarize and reply), commands, browser, files and code. Risky steps ask you first.';
  if (target === 'web') return 'Shelly searches the web, reads pages, plans steps, reads and writes files and starts long jobs. This build cannot press buttons or fill in forms on a site; search and read are the way to use it. It asks before it does anything risky.';
  return 'Shelly uses websites and the web: browses pages, searches and fills forms. It also makes plans, reads and writes files and starts long jobs. It asks before it sends or submits anything.';
}

/** The note under the chat title while Agent mode is on. */
export function agentModeBannerNote(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'Works this computer and the web from start to finish: screen, email, commands, browser, files and code. Ask it to check your inbox, summarize messages and draft or send replies. Books, long runs and scheduled jobs work in every mode. Risky steps still ask you first.';
  if (target === 'web') return 'Works the web, files and long jobs from start to finish: searches the web, reads pages, plans steps, reads and writes files, starts books and long runs, and schedules tasks. This build cannot press buttons or fill in forms on a site; use search and read page instead. Risky steps still ask you first.';
  return 'Works websites and the web from start to finish: opens pages, searches and fills forms. It also plans steps, reads and writes files, starts books and long runs, and schedules tasks. Risky steps still ask you first.';
}

/** Short label for the chat banner and action sheet. */
export function agentModeShort(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'computer and web';
  return target === 'web' ? 'web search and files' : 'websites and the web';
}

/** The hint for the Browse, GitHub and drafts tool group on the Tools screen. */
export function agentGroupHint(target: BuildTarget = currentTarget()): string {
  const rest = 'read and change your GitHub repos on their own branches (asks first), download, upload, pull and publish files, merge pull requests and start GitHub Actions, run code, and prepare drafts for you to approve';
  if (target === 'web') return `Search the web and read pages, ${rest}`;
  return `Open and use websites (asks before each press and each form field, unless you allow job applications on a site in the Browser screen), ${rest}`;
}

/** Help screen text for Agent mode, matched to what this build can do. */
export function agentHelpBody(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') {
    return 'Turn on Agent mode in Chat settings. Shelly can then work this computer and the web like a person: read and send your email (connect the mailbox under Coding rules, Email account; sending asks you first), use websites in the browser, look at desktop apps with a screenshot the vision model can see plus numbered controls and screen text, click, type and press keys (turn on Screen control under Computer access in the chat), run PowerShell commands to organize files or diagnose the PC, and use files and code step by step. Every risky step asks you first. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.';
  }
  if (target === 'web') {
    return 'Turn on Agent mode in Chat settings, or tap Agent mode on the Home screen. On this device, Shelly searches the web and reads pages, makes step plans, reads and writes files and documents, starts books and long runs, schedules tasks and does deep research. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.';
  }
  return 'Turn on Agent mode in Chat settings, or tap Agent mode on the Home screen. On this device, Shelly works like a person: opens pages in the browser, searches, clicks links, fills forms and reads the result. Shelly asks before it sends or submits anything. It also makes step plans, reads and writes files and documents, starts books and long runs, schedules tasks and does deep research. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.';
}

/** Help screen text for websites and the browser. */
export function browserHelpBody(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') {
    return 'To let Shelly use a real website, open a chat, open Chat settings and turn on Agent mode. Then ask in plain words, for example "Open example.com and click Learn more". Shelly opens the page in the Browser screen or a hidden page, reads it, and asks before each press or form field. Log in to the site yourself in Browser first: Shelly never sees your password. In Browser you can also allow routine presses on one site.';
  }
  if (target === 'web') {
    return 'This build has no built-in page that Shelly can click or type in. To use a site, ask in chat: Shelly can search the web, read the text of a page from its link and compare sources with deep research. To read a page yourself, open it in your own tab and paste the link in chat.';
  }
  return 'To let Shelly use a real website, open a chat, open Chat settings and turn on Agent mode. Then ask in plain words, for example "Open example.com and click Learn more". Shelly opens the page in the browser, reads it, and asks before each press or form field. Log in to the site yourself in Browser first: Shelly never sees your password. In Browser you can also allow routine presses on one site.';
}
