/** Drafts for finding clients. Each one is for the person to read, edit and send themselves; Atlas sends nothing. */
import { completeSmallTask } from '../services/engines';
import type { Message } from '../types';

export function outreachPrompt(input: { idealClient: string; lead: string; leadNotes: string; me: string; business: string; services: string }): string {
  return [
    `Write a short first message from ${input.me || '[your name]'} of ${input.business || '[business]'} to ${input.lead}.`,
    'Rules: under 120 words, plain and friendly, no hype, no exclamation marks. Say who you are, one specific way you could help them based only on the notes, and ask for a 15 minute call. Do not invent facts about them or results you have had.',
    input.services ? `Services offered: ${input.services}` : '',
    input.idealClient ? `Who the practice serves: ${input.idealClient}` : '',
    input.leadNotes ? `Notes about ${input.lead}: ${input.leadNotes}` : `Nothing is known about ${input.lead} yet; keep it general.`,
  ].filter(Boolean).join('\n');
}

export async function draftOutreach(input: Parameters<typeof outreachPrompt>[0]): Promise<string> {
  const messages = [{ id: `outreach-${Date.now()}`, role: 'user', content: outreachPrompt(input), timestamp: Date.now() }] as Message[];
  const text = (await completeSmallTask(messages, 'Wait for the current reply to finish, then draft the message.')).trim();
  if (text.length < 60) throw new Error('The model did not write a usable draft. Try again.');
  return text;
}
