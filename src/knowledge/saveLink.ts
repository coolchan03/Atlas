/**
 * Saves a web page into a project's knowledge base, so the project's chats can search and quote it like any document. The page is
 * read as text once (nothing on it is pressed), saved with its address and the day it was read, and kept up to MAX_LINK_CHARS long.
 */
import type { ToolDefinition } from '../services/tools/types';
import { localDay } from '../utils/localDay';

export const MAX_LINK_CHARS = 120_000;

/** A document name for a page: its first heading, else its address without the scheme. Pure. */
export function linkDocName(url: string, text: string): string {
  const heading = /^#{1,3}\s+(.+)$/m.exec(text)?.[1]?.trim();
  const fromUrl = url.replace(/^https?:\/\//i, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  return (heading || fromUrl || 'Saved link').replace(/[\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70);
}

/** The document text: where it came from and when, then the page. Pure. */
export function linkDocText(url: string, text: string, now = new Date()): string {
  return `Source: ${url}\nRead on: ${localDay(now)}\n\n${text.trim()}`;
}

interface SaveDeps {
  offGrid?: () => boolean;
  read: (url: string, maxChars: number) => Promise<string>;
  save: (p: { projectId: string; name: string; text: string }) => Promise<unknown>;
}

const defaultDeps = (): SaveDeps => ({
  offGrid: () => (require('../atlasTools/offGridState') as typeof import('../atlasTools/offGridState')).offGridOn(),
  read: (url, max) => (require('../services/tools/webPageReader') as typeof import('../services/tools/webPageReader')).readPageForTool(url, max),
  save: (p) => (require('../services/rag') as typeof import('../services/rag')).ragService.saveProjectNote({ ...p, mode: 'replace' }),
});

/** Reads the page and saves it into the project. Resolves with a sentence for the person; never throws for a page that fails. */
export async function saveLinkToProject(projectId: string | undefined, rawUrl: string, deps: SaveDeps = defaultDeps()): Promise<string> {
  const url = rawUrl.trim();
  if (!projectId) return 'Open a project first: a link is saved into a project\'s knowledge base.';
  if (!/^https?:\/\/\S+$/i.test(url)) return 'Give the full address, starting with https://.';
  if (deps.offGrid?.()) return 'Off-grid mode is on, so Atlantis does not go online to read the page.';
  let text: string;
  try { text = await deps.read(url, MAX_LINK_CHARS); } catch (error) {
    return `The page could not be read: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (!text.trim() || /returned no readable content/.test(text)) return 'The page has no text Atlantis can read, so nothing was saved.';
  const name = linkDocName(url, text);
  await deps.save({ projectId, name, text: linkDocText(url, text) });
  return `Saved "${name}" to the project's knowledge base. Its chats can search it now.`;
}

export const SAVE_LINK_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'save_link', name: 'save_link', displayName: 'Save a link to the project', icon: 'link', requiresNetwork: true,
    description: 'Read a web page and save it into this project\'s knowledge base as a document, so later chats can search and quote it. Use when the person shares a link and wants it kept, or says "save this", "add this to the project". Works in a project chat only.',
    parameters: { url: { type: 'string', description: 'The full address of the page', required: true } },
  },
];
