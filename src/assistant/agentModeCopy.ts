/** Platform-aware words and tools for Agent mode: websites on phones, web search and files on the web build, the whole computer on Windows. */
import { currentTarget, type BuildTarget } from '../platform/featureSupport';
import { capabilityStatus } from '../platform/capabilities';
import { toolHostReady } from '../platform/toolAvailability';
import { cachedToolRuntimeState } from '../platform/toolRuntimeState';

/** Browser tools that need a WebView the agent can drive: the Android and Windows apps have one, the plain web build does not. */
export const BROWSER_TOOL_IDS: string[] = ['browse_open', 'browse_read', 'browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'browse_scroll', 'browse_back', 'browse_resume', 'browse_key', 'browse_tabs', 'browse_autofill', 'browse_wait'];

/** Calendar tools that need the phone calendar. The web and Windows builds can add an event as a file instead. */
export const PHONE_CALENDAR_TOOL_IDS: string[] = ['calendar_events', 'edit_calendar_event'];

/** Web tools plus the task tools that need no computer control: the part of Agent mode that works on every build. */
export const AGENT_MODE_WEB_TOOL_IDS: string[] = [
  ...BROWSER_TOOL_IDS, 'check_page',
  'web_search', 'agent_reach', 'read_url', 'deep_research', 'clipboard_copy', 'share_text',
  'add_calendar_event', 'draft_message', 'ask_person', 'queue_for_approval',
  'work_in_steps', 'step_plan', 'work_plan', 'goal', 'manage_document', 'list_files', 'read_tool_output', 'search_chats', 'save_link',
  'write_book', 'start_long_run', 'schedule_task', 'start_role', 'role_status', 'answer_role', 'stop_role', 'activate_skill', 'save_skill', 'delegate_task', 'get_current_datetime',
  'run_code', 'run_checks',
  'find_leads', 'x_search', 'list_checkpoints', 'checkpoint_diff', 'restore_checkpoint', 'export_trajectory', 'improve_skill',
  'calendar_helper', 'business_playbook',
];

/** True on every build that can use only websites and the web in Agent mode. Only the Windows app can work the whole computer. */
export const agentModeIsWebOnly = (target: BuildTarget = currentTarget()): boolean => target !== 'windows';

/** True only where a built-in WebView can be driven: the Android and Windows apps, never the plain web build (audit B02). */
export const browserAutomationAvailable = (target: BuildTarget = currentTarget()): boolean => capabilityStatus('browser-webview', target) === 'available';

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
  if (target === 'android') return [
    'Android cannot control other installed apps. For a request that needs another app, Agent Mode explains this limit and offers the Android share sheet so you can send the text yourself.',
    'Desktop screen, shell commands and desktop apps need the Windows app.',
  ];
  return ['Phone calendar and sensor tools need the Android app.'];
}

/** The tools Agent mode adds on this build: web only on phones and the web build, the whole computer set on Windows. The plain web build leaves out browser tools it cannot drive. The capability registry removes any tool whose operations this build cannot run. */
export function agentModeToolsFor(all: string[], target: BuildTarget = currentTarget()): string[] {
  const phoneOnly = (id: string): boolean => target !== 'android' && PHONE_CALENDAR_TOOL_IDS.includes(id);
  let chosen: string[];
  if (!agentModeIsWebOnly(target)) {
    chosen = all.filter((id) => !phoneOnly(id));
  } else {
    const skipBrowser = target === 'web';
    chosen = all.filter((id) => (AGENT_MODE_WEB_TOOL_IDS.includes(id) || (target === 'android' && PHONE_CALENDAR_TOOL_IDS.includes(id))) && !(skipBrowser && BROWSER_TOOL_IDS.includes(id)));
  }
  const runtime = cachedToolRuntimeState(target);
  return chosen.filter((id) => toolHostReady(id, target, runtime));
}

/** One-line summary for the Home card and tiles. */
export function agentModeSummary(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'Shelly can use this computer with screen controls, the browser, PowerShell commands, files (move, copy, make folders, save a new text document in your Downloads folder), installed apps and code. Risky steps ask you first. Reading email needs a connected mailbox, or it can read your mail app on screen. Some sites and apps still need you to take over.';
  if (target === 'web') return 'Shelly searches the web, reads pages, plans steps, reads and writes files and starts long jobs. This build cannot press buttons or fill in forms on a site; search and read are the way to use it. It asks before it does anything risky.';
  return 'Shelly uses the built-in browser on websites: opens pages, finds buttons and fields by their words, fills forms, waits for pages to load and searches. It also makes plans, reads and writes files and starts long jobs. It cannot control other installed apps: for another app it offers the Android share sheet and you send the text yourself. It asks before it presses, types, sends or submits anything.';
}

/** The note under the chat title while Agent mode is on. */
export function agentModeBannerNote(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'Can use screen controls, commands, the browser, files (move, copy, make folders, save files in your Downloads folder), installed apps and code on this computer. Reading email needs a connected mailbox, or it can read your mail app on screen. Books, long runs and scheduled jobs work in every mode. Risky steps still ask you first. Some sites and apps need you to take over.';
  if (target === 'web') return 'Works the web, files and long jobs from start to finish: searches the web, reads pages, plans steps, reads and writes files, starts books and long runs, and schedules tasks. This build cannot press buttons or fill in forms on a site; use search and read page instead. Risky steps still ask you first.';
  return 'Uses the built-in browser on websites: opens pages, finds buttons and fields by their words, fills forms, waits for pages to load and searches. It also plans steps, reads and writes files, starts books and long runs, and schedules tasks. It cannot control other installed apps; for another app it offers the Android share sheet so you send the text yourself. Risky steps still ask you first.';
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
  const permit = ' A work permit bar in Work center and Agent lab shows what is allowed, lets you set writable roots for a project, and has a Stop button that halts all tool use.';
  if (target === 'windows') {
    return `Turn on Agent mode in Chat settings. Shelly can then use this computer within the limits of the connected model and the permissions you give: look at desktop apps with a screenshot the vision model can see plus numbered controls and screen text, click, type and press keys (turn on Screen control under Computer access in the chat), use websites in the browser, move, copy and make folders inside the folders you allow, open installed Start menu apps, run PowerShell commands to organize files or diagnose the PC, and use files and code step by step. Email needs a connected mailbox under Coding rules, Email account; sending asks you first. Some sites and apps need you to take over. Every risky step asks you first. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.${permit}`;
  }
  if (target === 'web') {
    return `Turn on Agent mode in Chat settings, or tap Agent mode on the Home screen. On this device, Shelly searches the web and reads pages, makes step plans, reads and writes files and documents, starts books and long runs, schedules tasks and does deep research. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.${permit}`;
  }
  return `Turn on Agent mode in Chat settings, or tap Agent mode on the Home screen. On this device, Shelly uses the built-in browser: opens pages in the browser, finds a button or field by its words, waits for late-loading pages, clicks links, fills forms and reads the result. It cannot control other installed apps; for another app it offers the Android share sheet so you send the text yourself. Shelly asks before it sends or submits anything. It also makes step plans, reads and writes files and documents, starts books and long runs, schedules tasks and does deep research. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.${permit}`;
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
