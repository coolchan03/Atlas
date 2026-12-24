import { replaceUnsafeText } from '../utils/safeText';
import { sha256 } from 'js-sha256';
import { parseBoundedHtml } from '../utils/boundedHtml';
import type { Conversation, Message } from '../types';

export type HistoryProvider = 'chatgpt' | 'claude' | 'gemini';
export const HISTORY_NAMES: Record<HistoryProvider, string> = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
export const HISTORY_LIMIT = 16 * 1024 * 1024;
const MAX_CHATS = 1000, MAX_TURNS = 2000, MAX_TURN_CHARS = 160000, MAX_TOTAL_CHARS = 8000000;
type Row = Record<string, unknown>;
type Turn = { role: 'user' | 'assistant'; content: string; timestamp: number };
export interface ImportedHistory { provider: HistoryProvider; key: string; title: string; createdAt: string; updatedAt: string; turns: Turn[] }
export interface HistoryPreview { provider: HistoryProvider; chats: ImportedHistory[]; skipped: number; omittedBlocks: number }
const object = (v: unknown): Row | null => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Row : null;
const string = (v: unknown): string => typeof v === 'string' ? v : '';
function timestamp(value: unknown): number {
  const ms = typeof value === 'number' ? value * (value < 100000000000 ? 1000 : 1) : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) && ms >= 0 && ms <= 8.64e15 ? Math.floor(ms) : 0;
}
function textBlocks(blocks: unknown, kind: 'parts' | 'claude', report: HistoryPreview): string {
  if (!Array.isArray(blocks)) return '';
  const out: string[] = [];
  for (const b of blocks) {
    if (kind === 'parts' && typeof b === 'string') { out.push(b); continue; }
    const row = object(b);
    if (kind === 'claude' && row?.type === 'text' && typeof row.text === 'string') out.push(row.text);
    else report.omittedBlocks++;
  }
  return out.join('\n\n').trim();
}
function addTurn(out:Turn[], input:{role:unknown;content:string;at:unknown}):void {
  const {role,content,at}=input;
  if ((role !== 'user' && role !== 'assistant') || !content.trim()) return;
  if (content.length > MAX_TURN_CHARS || out.length >= MAX_TURNS) throw new Error('A conversation exceeds the import limit. Split it before importing.');
  out.push({ role, content, timestamp: timestamp(at) });
}
function chatGPT(row: Row, report: HistoryPreview): Turn[] {
  const mapping = object(row.mapping);
  if (!mapping || typeof row.current_node !== 'string') throw new Error('The ChatGPT conversation has no active branch.');
  let next: string | null = row.current_node;
  const seen = new Set<string>(), nodes: Row[] = [];
  while (next !== null) {
    if (seen.has(next) || seen.size >= 10000) throw new Error('The conversation branch is cyclic or too large.');
    seen.add(next);
    const node:Row|null = Object.prototype.hasOwnProperty.call(mapping, next) ? object(mapping[next]) : null;
    if (!node) throw new Error('The conversation branch is incomplete.');
    nodes.push(node);
    if (node.parent == null) next = null;
    else if (typeof node.parent === 'string') next = node.parent;
    else throw new Error('The conversation branch is invalid.');
  }
  const turns: Turn[] = [];
  for (const node of nodes.reverse()) {
    const m = object(node.message), role = object(m?.author)?.role, body = object(m?.content), meta = object(m?.metadata);
    if (!m || !body || meta?.is_visually_hidden_from_conversation || meta?.is_user_system_message || (role !== 'user' && role !== 'assistant')) continue;
    if (body.content_type !== 'text' && body.content_type !== 'multimodal_text') { report.omittedBlocks++; continue; }
    addTurn(turns,{role,content:textBlocks(body.parts,'parts',report),at:m.create_time});
  }
  return turns;
}
function claude(row: Row, report: HistoryPreview): Turn[] {
  if (!Array.isArray(row.chat_messages)) return [];
  const turns: Turn[] = [];
  for (const value of row.chat_messages) {
    const m = object(value);
    if (!m) continue;
    const role = m.sender === 'human' ? 'user' : m.sender === 'assistant' ? 'assistant' : null;
    if (!role) continue;
    addTurn(turns,{role,content:Array.isArray(m.content)?textBlocks(m.content,'claude',report):string(m.text),at:m.created_at});
    if (Array.isArray(m.attachments)) report.omittedBlocks += m.attachments.length;
    if (Array.isArray(m.files)) report.omittedBlocks += m.files.length;
  }
  return turns;
}
function htmlText(value: string): string {
  const root = parseBoundedHtml(value, { parse: { blockTextElements: { script: false, style: false, noscript: false, pre: true } } });
  for (const el of root.querySelectorAll('script,style,noscript,iframe,object,embed,img,svg,video,audio')) el.remove();
  return root.structuredText.trim();
}
function gemini(row: Row, report: HistoryPreview): Turn[] {
  if (row.header !== 'Gemini Apps' || !/^Prompted\s/.test(string(row.title))) return [];
  const turns: Turn[] = [];
  addTurn(turns,{role:'user',content:string(row.title).replace(/^Prompted\s+/,'').trim(),at:row.time});
  if (Array.isArray(row.safeHtmlItem)) addTurn(turns,{role:'assistant',content:row.safeHtmlItem.map(x=>htmlText(string(object(x)?.html))).filter(Boolean).join('\n\n'),at:row.time});
  if (!turns.some(t => t.role === 'assistant')) report.omittedBlocks++;
  return turns;
}
function matchesProvider(row:Row,provider:HistoryProvider):boolean {
  if(provider==='chatgpt')return !!object(row.mapping);
  if(provider==='claude')return Array.isArray(row.chat_messages);
  return row.header==='Gemini Apps';
}
function makeHistory(row:Row,turns:Turn[],provider:HistoryProvider):ImportedHistory {
  const sourceId=string(row.id)||string(row.conversation_id)||string(row.uuid);
  const fingerprint=sha256(JSON.stringify([sourceId,turns])).slice(0,40);
  const key=`import-${provider}-${fingerprint}`;
  const createdAt=new Date(timestamp(row.create_time??row.created_at??row.time)||turns[0].timestamp).toISOString();
  const updatedAt=new Date(Math.max(Date.parse(createdAt),timestamp(row.update_time??row.updated_at??row.time)||turns[turns.length-1].timestamp)).toISOString();
  const title=replaceUnsafeText(provider==='gemini'?turns[0].content:string(row.title)||string(row.name)||turns[0].content, {collapseRuns:true}).trim().slice(0,100)||'Imported conversation';
  return {provider,key,title,createdAt,updatedAt,turns};
}
function parseRecord(value:unknown,report:HistoryPreview):ImportedHistory|null {
  const row=object(value);
  if(!row||!matchesProvider(row,report.provider))return null;
  const turns=report.provider==='chatgpt'?chatGPT(row,report):report.provider==='claude'?claude(row,report):gemini(row,report);
  return turns.length?makeHistory(row,turns,report.provider):null;
}
export function parseExternalHistory(raw:string,provider:HistoryProvider):HistoryPreview {
  if(raw.length>HISTORY_LIMIT)throw new Error('Choose a JSON file under 16 MB.');
  const parsed:unknown=JSON.parse(raw.replace(/^\uFEFF/,''));
  if(!Array.isArray(parsed))throw new Error('Choose an extracted conversation or Gemini activity JSON list.');
  if(parsed.length>MAX_CHATS)throw new Error('Choose at most 1,000 records. Split the JSON list first.');
  const report:HistoryPreview={provider,chats:[],skipped:0,omittedBlocks:0};
  const seen=new Set<string>();
  let total=0;
  for(const value of parsed){
    const chat=parseRecord(value,report);
    if(!chat||seen.has(chat.key)){report.skipped++;continue;}
    seen.add(chat.key);
    total+=chat.turns.reduce((n,t)=>n+t.content.length,0);
    if(total>MAX_TOTAL_CHARS)throw new Error('The import contains over 8 million characters. Split the JSON file first.');
    report.chats.push(chat);
  }
  if(!report.chats.length)throw new Error(`No supported conversation text was found for ${HISTORY_NAMES[provider]}.`);
  return report;
}
/** Imported data cannot create tools, agents, credentials, attachments or executable actions. */
export function importedConversations(preview:HistoryPreview,opts:{selected:ReadonlySet<string>;existingIds:ReadonlySet<string>;modelId:string}):Conversation[] {
  const {selected,existingIds,modelId}=opts;
  const seen = new Set(existingIds);
  const result: Conversation[] = [];
  for (const chat of preview.chats) {
    if (!selected.has(chat.key) || seen.has(chat.key)) continue;
    seen.add(chat.key);
    const messages: Message[] = chat.turns.map((t, i) => ({ id: `${chat.key}-${i}`, role: t.role, content: t.content, timestamp: t.timestamp || Date.parse(chat.createdAt) }));
    result.push({ id: chat.key, title: `[${HISTORY_NAMES[chat.provider]}] ${chat.title}`, titleAuto: false, modelId, messages, createdAt: chat.createdAt, updatedAt: chat.updatedAt, enabledTools: [], importOrigin: chat.provider });
  }
  return result;
}
