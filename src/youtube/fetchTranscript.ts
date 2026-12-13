/** Fetches a video's captions and returns them as text, or a sentence saying why not. The only network code for the YouTube tool. */
import type { ToolDefinition } from '../services/tools/types';
import { captionTracks, formatTimedText, pickTrack, youtubeId } from './transcript';

const MAX_CHARS = 24000;

type Fetcher = (url: string) => Promise<{ ok: boolean; text: () => Promise<string> }>;

/** The transcript of a video, cut to what fits in one reply. `fetcher` is injectable so the rules are tested without a network. */
export async function fetchTranscript(link: string, language = 'en', fetcher: Fetcher = (u) => fetch(u)): Promise<string> {
  const id = youtubeId(link);
  if (!id) return 'That is not a YouTube link. Give a watch link, a youtu.be link or the 11-character video id.';
  const page = await fetcher(`https://www.youtube.com/watch?v=${id}`);
  if (!page.ok) return 'YouTube did not give the video page. Try again later.';
  const track = pickTrack(captionTracks(await page.text()), language);
  if (!track) return 'This video has no captions to read. Nothing is transcribed here, so there are no notes to make from it.';
  const captions = await fetcher(track.baseUrl);
  if (!captions.ok) return 'YouTube did not give the captions. Try again later.';
  const text = formatTimedText(await captions.text());
  if (!text) return 'The captions were empty.';
  const kind = track.auto ? 'automatic captions' : 'captions';
  const body = text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n[The rest was cut because it is long.]` : text;
  return `Transcript from the video's ${kind} (${track.languageCode || 'unknown language'}). Make notes from it: the main points in order, with the time each starts.\n\n${body}`;
}

export const YOUTUBE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'youtube_transcript', name: 'youtube_transcript', displayName: 'YouTube transcript', icon: 'youtube',
    description: 'Read the captions of a YouTube video as timestamped text, so notes can be made from it. Only captions the video already has are read.',
    parameters: {
      url: { type: 'string', description: 'The YouTube link or video id', required: true },
      language: { type: 'string', description: 'Language code, default en' },
    },
  },
];

export async function runYoutubeTool(args: Record<string, unknown>): Promise<string> {
  const url = typeof args.url === 'string' ? args.url.trim() : '';
  if (!url) throw new Error('Missing required parameter: url');
  return fetchTranscript(url, typeof args.language === 'string' && args.language ? args.language.toLowerCase() : 'en');
}
