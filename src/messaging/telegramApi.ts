/**
 * The few Telegram Bot API calls Atlas uses. Every call is a GET with its fields in the address, because the Windows app lets
 * GET requests through to any site and a POST would be stopped there. The bot token is the person's own, made with @BotFather.
 */
export interface TgUser { id: number; username?: string; first_name?: string }
export interface TgMessage { message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string }
export interface TgCallback { id: string; from: TgUser; data?: string; message?: TgMessage }
export interface TgUpdate { update_id: number; message?: TgMessage; callback_query?: TgCallback }
export interface TgButton { text: string; callback_data: string }

export class TelegramError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;

/** The address of one call, with each field as a query value (objects as JSON, as the Bot API accepts). */
export function callUrl(token: string, method: string, fields: Record<string, unknown> = {}): string {
  const q = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : String(v))}`)
    .join('&');
  return `https://api.telegram.org/bot${token}/${method}${q ? `?${q}` : ''}`;
}

export interface Bot { fetcher: Fetch; token: string; signal?: AbortSignal }

/** One call. Telegram's own words come back in the error, with the token never in it. */
export async function tgCall<T>(bot: Bot, method: string, fields?: Record<string, unknown>): Promise<T> {
  const res = await bot.fetcher(callUrl(bot.token, method, fields), { signal: bot.signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.ok) {
    const said = typeof body?.description === 'string' ? body.description : `error ${res.status}`;
    throw new TelegramError(res.status === 401 || res.status === 404 ? 'Telegram did not accept the bot token. Check it in @BotFather.' : `Telegram said: ${said}`, res.status);
  }
  return body.result as T;
}

/** Telegram allows 4096 characters a message; longer answers are cut into parts at line breaks. */
export function splitForTelegram(text: string, max = 4000): string[] {
  const parts: string[] = [];
  let rest = text.trim() || '(empty answer)';
  while (rest.length > max) {
    const cut = rest.lastIndexOf('\n', max) > max / 2 ? rest.lastIndexOf('\n', max) : max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  parts.push(rest);
  return parts;
}
