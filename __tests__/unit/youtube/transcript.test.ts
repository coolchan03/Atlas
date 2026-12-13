import { captionTracks, formatTimedText, pickTrack, youtubeId } from '../../../src/youtube/transcript';
import { fetchTranscript, runYoutubeTool } from '../../../src/youtube/fetchTranscript';
import { classifyTool } from '../../../src/services/tools/toolPolicy';

const TRACKS = [
  { baseUrl: 'https://www.youtube.com/api/timedtext?v=abc&lang=en&kind=asr', languageCode: 'en', kind: 'asr' },
  { baseUrl: 'https://www.youtube.com/api/timedtext?v=abc&lang=en', languageCode: 'en' },
  { baseUrl: 'https://www.youtube.com/api/timedtext?v=abc&lang=de', languageCode: 'de' },
];
const PAGE = `<html><script>var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":${JSON.stringify(TRACKS).replace(/&/g, '\\u0026')},"audioTracks":[]}}};</script></html>`;
const XML = '<transcript><text start="0.5" dur="2">Hello &amp;amp; welcome</text><text start="4" dur="2">it&amp;#39;s a plan</text><text start="40" dur="3">Second part</text></transcript>';

it('finds the video id in the usual links and refuses others', () => {
  expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe('dQw4w9WgXcQ');
  expect(youtubeId('https://youtu.be/dQw4w9WgXcQ?si=x')).toBe('dQw4w9WgXcQ');
  expect(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  expect(youtubeId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  expect(youtubeId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  expect(youtubeId('not a link')).toBeNull();
});

it('reads the caption tracks from the page and prefers a person-written one in the language', () => {
  const tracks = captionTracks(PAGE);
  expect(tracks).toHaveLength(3);
  expect(tracks[1].baseUrl).toContain('lang=en');
  expect(pickTrack(tracks, 'en')).toMatchObject({ languageCode: 'en', auto: false });
  expect(pickTrack(tracks, 'fr')).toMatchObject({ languageCode: 'en' });
  expect(captionTracks('<html></html>')).toEqual([]);
});

it('turns timed text into timestamped paragraphs and decodes the double-encoded markup', () => {
  expect(formatTimedText(XML)).toBe("[0:00] Hello & welcome it's a plan\n[0:40] Second part");
});

it('fetches the page, then the captions, and says why when it cannot', async () => {
  const fetcher = jest.fn(async (url: string) => ({ ok: true, text: async () => (url.includes('/watch') ? PAGE : XML) }));
  const out = await fetchTranscript('https://youtu.be/dQw4w9WgXcQ', 'en', fetcher);
  expect(out).toContain("from the video's captions (en)");
  expect(out).toContain('[0:40] Second part');
  expect(fetcher).toHaveBeenCalledTimes(2);

  expect(await fetchTranscript('https://youtu.be/dQw4w9WgXcQ', 'en', async () => ({ ok: true, text: async () => '<html></html>' }))).toContain('no captions to read');
  expect(await fetchTranscript('https://youtu.be/dQw4w9WgXcQ', 'en', async () => ({ ok: false, text: async () => '' }))).toContain('did not give the video page');
  expect(await fetchTranscript('hello', 'en', fetcher)).toContain('not a YouTube link');
  await expect(runYoutubeTool({})).rejects.toThrow('Missing required parameter: url');
});

it('asks the person first, like any tool that reads the network', () => {
  expect(classifyTool('youtube_transcript')).toBe('network');
});
