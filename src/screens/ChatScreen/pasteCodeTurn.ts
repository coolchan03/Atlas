/**
 * The GitHub part of a chat turn: any github.com links in the message are read and their code is added to what the model sees.
 * The folders made for a chat are remembered so deleting the chat removes them.
 */
import { findGitHubLinks, fetchPastedLink, codeForPrompt, deletePastedCode } from '../../services/github/githubPaste';

const MAX_LINKS_PER_MESSAGE = 3;
const folders = new Map<string, string[]>();

/** Text to add to the prompt for the links in this message. Empty when the message has no GitHub link. */
export async function pastedGitHubCode(messageText: string, conversationId: string, options: { persist?: boolean } = {}): Promise<string> {
  let text = '';
  for (const link of findGitHubLinks(messageText).slice(0, MAX_LINKS_PER_MESSAGE)) {
    const code = await fetchPastedLink(link, options);
    if (options.persist !== false && code.files.length) folders.set(conversationId, [...(folders.get(conversationId) ?? []), code.id]);
    else await deletePastedCode(code.id);
    text += codeForPrompt(code, `${link.owner}/${link.repo}${link.path ? '/'.concat(String(link.path)) : ''}`);
  }
  return text;
}

/** Deletes the scratch folders made for a chat. Called when the chat is deleted. */
export async function forgetPastedCode(conversationId: string): Promise<void> {
  const ids = folders.get(conversationId) ?? [];
  folders.delete(conversationId);
  for (const id of ids) await deletePastedCode(id);
}
