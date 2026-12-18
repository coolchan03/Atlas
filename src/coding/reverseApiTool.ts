/**
 * The capture_api tool: runs the reverse-api-engineer CLI (github.com/kalil0321/reverse-api-engineer, MIT) on a site the person
 * names. The CLI drives a browser, records the site's network traffic to a HAR file and writes a client for the endpoints it
 * used. Windows only: the command runs through the desktop shell, so the person approves it like any other run_shell call.
 * The generated client is only written to disk. Nothing here runs it.
 */
import type { ToolDefinition } from '../services/tools/types';
import { isBlockedUrl, hostOf } from '../services/tools/urlSafety';

export const REVERSE_API_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'capture_api', name: 'capture_api', displayName: 'Capture a site\'s API', windowsOnly: true, icon: 'share-2',
    description: 'Open a website in a browser, record the network traffic it makes while doing the goal, and write a Python API client for the endpoints it used. Use it when the person wants data from a site that has no API. The person approves the run first. The generated client is saved to disk; review it before running it.',
    parameters: {
      url: { type: 'string', description: 'The website to visit, e.g. https://example.com/jobs', required: true },
      goal: { type: 'string', description: 'What to fetch from the site, in one line, e.g. "fetch all open job listings"', required: true },
    },
  },
];

/** Single-quotes a value for PowerShell, doubling any single quote inside it, so a URL or goal cannot end the argument. */
export const psQuote = (value: string): string => `'${value.replace(/'/g, "''")}'`;

/** The CLI call for one capture: agent mode, no prompts, one JSON document on stdout. */
export function buildCaptureCommand(url: string, goal: string): string {
  return `reverse-api-engineer agent --prompt ${psQuote(goal)} --url ${psQuote(url)} --json --no-interactive`;
}

export interface CaptureResult {
  status: 'ok' | 'error';
  run_id?: string | null;
  har_path?: string | null;
  script_path?: string | null;
  error?: string | null;
}

/** Pulls the CLI's JSON document out of the shell output. Null when the output holds no JSON (the CLI is missing, or it crashed). */
export function parseCaptureReply(shellText: string): CaptureResult | null {
  const start = shellText.indexOf('{');
  const end = shellText.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(shellText.slice(start, end + 1)) as CaptureResult;
    return parsed && typeof parsed.status === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

/** The chat text for a finished capture: the paths, and the next step. */
function describeCapture(result: CaptureResult): string {
  if (result.status !== 'ok') return `The capture did not finish. ${result.error ?? 'No reason was given.'}`;
  const lines = [`Captured the site. Run ${result.run_id ?? 'unknown'}.`];
  if (result.script_path) lines.push(`API client: ${result.script_path}`);
  if (result.har_path) lines.push(`Traffic (HAR file): ${result.har_path}. The reverse_engineer tool can list the endpoints in it.`);
  lines.push('Review the client before running it: it makes real requests to the site.');
  return lines.join('\n');
}

/** The tool's arguments in, the chat text out. Refuses a bad URL before any command runs. */
export async function runReverseApiTool(args: Record<string, unknown>): Promise<string> {
  const { runShellCommand } = require('../services/tools/shellTool') as typeof import('../services/tools/shellTool');
  const url = typeof args.url === 'string' ? args.url.trim() : '';
  const goal = typeof args.goal === 'string' ? args.goal.trim() : '';
  if (!url || !goal) return 'Give a website (url) and what to fetch from it (goal).';
  if (!/^https?:\/\//i.test(url) || !hostOf(url) || isBlockedUrl(url)) return 'Only a public http or https website can be captured.';
  const shellText = await runShellCommand(buildCaptureCommand(url, goal));
  const result = parseCaptureReply(shellText);
  if (!result) return `The capture did not run. Install the CLI first with: uv tool install reverse-api-engineer\n${shellText}`;
  return describeCapture(result);
}
