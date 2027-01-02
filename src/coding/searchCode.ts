/**
 * search_code: finds text in the project's files, like grep, so the Coder can see where a name is defined or used before it
 * changes anything. It searches the work folder in a coding chat on the Windows app and the app's workspace elsewhere, skips
 * dependency and build folders, and returns at most MAX_HITS lines as path:line: text. Read only.
 */
import type { ToolDefinition } from '../services/tools/types';
import type { RepoFile } from './repoMap';

export const MAX_HITS = 60;
const LINE_CHARS = 200;

export interface SearchOptions { regex?: boolean; caseSensitive?: boolean; pathFilter?: string }

/** Builds the matcher. A bad regular expression is refused with a plain sentence. */
export function matcherFor(query: string, opts: SearchOptions = {}): RegExp {
  const flags = opts.caseSensitive ? '' : 'i';
  if (!opts.regex) return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  try { return new RegExp(query, flags); } catch { throw new Error(`"${query}" is not a valid regular expression. Search for plain text instead.`); }
}

/** The matching lines of the files, as path:line: text. Pure, so tests need no files. */
export function searchFiles(files: RepoFile[], query: string, opts: SearchOptions = {}): string {
  const q = query.trim();
  if (!q) throw new Error('Say what text to search for.');
  const match = matcherFor(q, opts);
  const only = opts.pathFilter?.trim().toLowerCase();
  const hits: string[] = [];
  let total = 0;
  for (const file of files) {
    if (only && !file.path.toLowerCase().includes(only)) continue;
    file.text.split('\n').forEach((line, i) => {
      if (!match.test(line)) return;
      total += 1;
      if (hits.length < MAX_HITS) hits.push(`${file.path}:${i + 1}: ${line.trim().slice(0, LINE_CHARS)}`);
    });
  }
  if (!total) return `No line in ${files.length} files matches "${q}".`;
  const more = total > hits.length ? `\n${total - hits.length} more matches not shown. Search for something narrower, or give path_filter.` : '';
  return `${total} match${total === 1 ? '' : 'es'} for "${q}":\n${hits.join('\n')}${more}`;
}

/** The tool: searches the chat's or project's code folder. */
export async function runSearchCodeTool(args: Record<string, unknown>, context?: { conversationId?: string; projectId?: string }): Promise<string> {
  const query = typeof args.query === 'string' ? args.query : '';
  const { workRootForChat, workRootForProject } = require('./workFolder') as typeof import('./workFolder');
  const { readRepoFiles, TEXT_FILE } = require('./repoFiles') as typeof import('./repoFiles');
  const DT = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  const root = (await workRootForChat(context?.conversationId).catch(() => null))
    ?? (await workRootForProject(context?.projectId).catch(() => null))
    ?? await DT.workspaceDir();
  const files = await readRepoFiles(root, TEXT_FILE);
  return searchFiles(files, query, { regex: args.regex === true, caseSensitive: args.case_sensitive === true, pathFilter: typeof args.path_filter === 'string' ? args.path_filter : undefined });
}

export const SEARCH_CODE_TOOL_SPECS: ToolDefinition[] = [{
  id: 'search_code',
  name: 'search_code',
  displayName: 'Search code',
  description: 'Find text in the project files, like grep: where a function, name or message is defined or used. Returns path:line: text for each match. Use it before changing code you have not read.',
  icon: 'search',
  parameters: {
    query: { type: 'string', description: 'The text to find, such as a function name or an error message', required: true },
    regex: { type: 'boolean', description: 'Optional. Treat the query as a regular expression' },
    case_sensitive: { type: 'boolean', description: 'Optional. Match upper and lower case exactly' },
    path_filter: { type: 'string', description: 'Optional. Only files whose path contains this, such as src/ or .py' },
  },
}];
