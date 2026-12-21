/** Platform-aware words and tools for Agent mode: websites and the web on Android and web, the computer on Windows. */
import { Platform } from 'react-native';
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

/** Browser and web tools: the part of Agent mode that works on every build. */
export const AGENT_MODE_WEB_TOOL_IDS: string[] = [
  'browse_open', 'browse_read', 'browse_click', 'browse_type', 'browse_scroll', 'browse_back', 'browse_key', 'browse_autofill', 'check_page',
  'web_search', 'read_url', 'deep_research', 'clipboard_copy', 'share_text',
];

/** True on a real Android phone. The Windows web build also reports Android from the shim, so check the target too. */
export const agentModeIsWebOnly = (target: BuildTarget = currentTarget(), os: string = Platform.OS): boolean => target === 'android' && os === 'android';

/** The tools Agent mode adds on this build: web only on Android and web, the whole computer set on Windows. */
export function agentModeToolsFor(all: string[], target: BuildTarget = currentTarget(), os: string = Platform.OS): string[] {
  return agentModeIsWebOnly(target, os) || target === 'web' ? all.filter((id) => AGENT_MODE_WEB_TOOL_IDS.includes(id)) : all;
}

/** One-line summary for the Home card and tiles. */
export function agentModeSummary(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'Shelly works this computer and the web: screen, commands, browser, files and code. Risky steps ask you first.';
  if (target === 'web') return 'Shelly uses websites in the browser: opens pages, searches and fills forms. It asks before it sends or submits.';
  return 'Shelly uses websites and the web: browses pages, searches and fills forms. It asks before it sends or submits anything.';
}

/** The note under the chat title while Agent mode is on. */
export function agentModeBannerNote(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') return 'Works this computer and the web from start to finish: screen, commands, browser, files and code. Books, long runs and scheduled jobs work in every mode. Risky steps still ask you first.';
  return 'Works websites and the web from start to finish: opens pages, searches and fills forms. Books, long runs and scheduled jobs work in every mode. Risky steps still ask you first.';
}

/** Short label for the chat banner and action sheet. */
export function agentModeShort(target: BuildTarget = currentTarget()): string {
  return target === 'windows' ? 'computer and web' : 'websites and the web';
}

/** Help screen text for Agent mode, matched to what this build can do. */
export function agentHelpBody(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') {
    return 'Turn on Agent mode in Chat settings. Shelly can then work this computer and the web like a person: use websites and webmail in the browser, look at desktop apps, click, type and press keys (turn on Screen control under Computer access in the chat), run PowerShell commands to organize files or diagnose the PC, and use files and code step by step. Every risky step asks you first. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.';
  }
  return 'Turn on Agent mode in Chat settings. On this device, Shelly uses websites and the web like a person: opens pages in the browser, searches, clicks links, fills forms and reads the result. Shelly asks before it sends or submits anything. It does not control desktop apps or run computer commands here. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.';
}

/** Help screen text for websites and the browser. */
export function browserHelpBody(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') {
    return 'To let Shelly use a real website, open a chat, open Chat settings and turn on Agent mode. Then ask in plain words, for example "Open example.com and click Learn more". Shelly opens the page in the Browser screen or a hidden page, reads it, and asks before each press or form field. Log in to the site yourself in Browser first: Shelly never sees your password. In Browser you can also allow routine presses on one site.';
  }
  return 'To let Shelly use a real website, open a chat, open Chat settings and turn on Agent mode. Then ask in plain words, for example "Open example.com and click Learn more". Shelly opens the page in the browser, reads it, and asks before each press or form field. Log in to the site yourself in Browser first: Shelly never sees your password. In Browser you can also allow routine presses on one site.';
}
