/**
 * Builds or changes the canvas widget from a plain description typed on the designer screen ("show the UV for today as
 * colored pills", "make the text bigger"). The model gets the same guide the chat tool gives it, the design as it stands and
 * the request, and answers with the whole design as JSON. Nothing is saved here: the screen saves the result, so Undo brings
 * the earlier design back.
 */
import type { Message } from '../../types';
import { normalizeCanvas, type CanvasDesign } from './canvasDesign';
import { runCanvasTool } from './canvasTool';

/** Asks the model and returns its reply text. Kept as a parameter so the screen can pass the loaded model and tests a fake. */
export type Ask = (messages: Message[]) => Promise<string>;

export interface DescribeResult { design?: CanvasDesign; issues: string[]; error?: string }

const RULES = [
  'You design a home-screen widget for the user. Reply with only the whole design as one JSON object, no other words and no code fence.',
  'Change only what the request asks for and keep everything else of the current design as it is, including its "id".',
  'When the request is for a new widget, replace the layers but still keep the "id".',
].join(' ');

const message = (role: Message['role'], content: string): Message => ({ id: role, role, content, timestamp: 0 });

/** The JSON object in a reply: from the first { to the last }, with any thinking and code fence left out. */
export function jsonIn(reply: string): string | null {
  const text = reply.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return start >= 0 && end > start ? text.slice(start, end + 1) : null;
}

function read(reply: string, id: string): DescribeResult {
  const json = jsonIn(reply);
  if (!json) return { issues: [], error: 'The answer had no design in it.' };
  try {
    const { design, issues } = normalizeCanvas({ ...JSON.parse(json), id });
    return { design, issues };
  } catch (e) {
    return { issues: [], error: `The design was not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** The design the request asks for, built from the current one. One second try when the first answer cannot be read. */
export async function designFromDescription(request: string, current: CanvasDesign, ask: Ask): Promise<DescribeResult> {
  const wanted = request.trim();
  if (!wanted) return { issues: [], error: 'Say what the widget should show or do.' };
  const guide = await runCanvasTool({ action: 'show' });
  const messages = [message('system', `${RULES}\n\n${guide}`), message('user', `Current design id: ${current.id}\n\nRequest: ${wanted}`)];
  const first = await ask(messages);
  const result = read(first, current.id);
  if (result.design) return result;
  const again = await ask([...messages, message('assistant', first), message('user', `${result.error} Reply with only the whole design as one JSON object.`)]);
  return read(again, current.id);
}
