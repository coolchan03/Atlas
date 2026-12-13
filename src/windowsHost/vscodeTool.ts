/** Opens a file at a line, or a folder, in VS Code from a coding chat (Windows app). Relative paths are under the work folder. */
import type { ToolDefinition } from '../services/tools/types';
import { useWorkFolder, inWorkFolder, virtualFolder } from '../coding/workFolder';
import { callDesktop } from './host';

/** The path as the file layer reads it: relative paths go under the work folder, drive paths become /C:/... */
export function vscodePath(path: string, folder: string): string {
  const p = path.trim();
  if (/^[A-Za-z]:[\\/]/.test(p)) return virtualFolder(p);
  return inWorkFolder(p, folder);
}

export async function runVscodeTool(args: Record<string, unknown>): Promise<string> {
  const path = typeof args.path === 'string' ? args.path : '';
  if (!path.trim()) throw new Error('Missing required parameter: path');
  const line = Number(args.line);
  try {
    const r = await callDesktop<{ opened: string }>('vscode:open', { path: vscodePath(path, useWorkFolder.getState().folder), line: Number.isInteger(line) ? line : undefined });
    return `Opened ${r.opened} in VS Code${Number.isInteger(line) && line > 0 ? ` at line ${line}` : ''}. If nothing opened, VS Code is not installed on this PC.`;
  } catch (e) {
    return `VS Code did not open: ${e instanceof Error ? e.message : String(e)}`;
  }
}

export const VSCODE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'open_in_vscode', name: 'open_in_vscode', displayName: 'Open in VS Code', icon: 'code', windowsOnly: true,
    description: 'Open a file (at a line) or a folder in Visual Studio Code on this PC, so the person can read or edit it there. Relative paths are inside the work folder.',
    parameters: {
      path: { type: 'string', description: 'File or folder, relative to the work folder or a full path', required: true },
      line: { type: 'number', description: 'Line to open the file at' },
    },
  },
];
