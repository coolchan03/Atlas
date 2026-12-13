/**
 * A YouTube video's captions as text, for notes. Pure parsing here, so it is tested without a network: the video id from a link, the
 * caption track from the video page, and the timed text turned into short timestamped paragraphs. fetchTranscript.ts does the fetching.
 * Only captions the video already has are read; nothing is transcribed here.
 */
export interface CaptionTrack { baseUrl: string; languageCode: string; auto: boolean }

const ID = /^[A-Za-z0-9_-]{11}$/;

/** The 11-character video id from a watch, short, embed or shorts link, or from a bare id. Null when there is none. */
export function youtubeId(input: string): string | null {
  const text = input.trim();
  if (ID.test(text)) return text;
  try {
    const url = new URL(text);
    const host = url.hostname.replace(/^www\.|^m\./, '');
    const candidate = host === 'youtu.be' ? url.pathname.slice(1)
      : host === 'youtube.com' || host === 'music.youtube.com' ? (url.searchParams.get('v') ?? url.pathname.split('/').filter(Boolean).slice(-1)[0] ?? '')
        : '';
    return ID.test(candidate) ? candidate : null;
  } catch { return null; }
}

/** The caption tracks listed in a video page's HTML. Empty when the video has none or the page changed shape. */
export function captionTracks(html: string): CaptionTrack[] {
  const start = html.indexOf('"captionTracks":');
  if (start === -1) return [];
  const from = html.indexOf('[', start);
  let depth = 0;
  for (let i = from; i < html.length && i - from < 20000; i += 1) {
    if (html[i] === '[') depth += 1;
    else if (html[i] === ']' && --depth === 0) {
      try {
        const list = JSON.parse(html.slice(from, i + 1)) as Array<{ baseUrl?: string; languageCode?: string; kind?: string }>;
        return list.filter((t) => typeof t.baseUrl === 'string').map((t) => ({ baseUrl: t.baseUrl as string, languageCode: t.languageCode ?? '', auto: t.kind === 'asr' }));
      } catch { return []; }
    }
  }
  return [];
}

/** The track to read: a person-written one in the wanted language, else an automatic one in it, else the first track. */
export function pickTrack(tracks: CaptionTrack[], language = 'en'): CaptionTrack | null {
  const same = tracks.filter((t) => t.languageCode.toLowerCase().startsWith(language));
  return same.find((t) => !t.auto) ?? same[0] ?? tracks[0] ?? null;
}

const decode = (s: string): string => s
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&apos;/g, "'");

const stamp = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Timed-text XML as paragraphs of about `window` seconds, each starting with its time. Caption markup is double-encoded, so it is decoded twice. */
export function formatTimedText(xml: string, window = 30): string {
  const lines: string[] = [];
  let start = -Infinity;
  let words: string[] = [];
  const flush = () => { if (words.length) lines.push(`[${stamp(Math.max(0, start))}] ${words.join(' ')}`); words = []; };
  for (const m of xml.matchAll(/<text\b[^>]*\bstart="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    const at = Number(m[1]);
    const piece = decode(decode(m[2])).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!piece) continue;
    if (at - start >= window) { flush(); start = at; }
    words.push(piece);
  }
  flush();
  return lines.join('\n');
}
