import { harEndpoints, formatEndpoints, pathPattern, decodeString, jsonToTypes, fileInfo } from '../../../src/devlinks/reverseEngineer';
import { vercelStatus, formatDeployments } from '../../../src/devlinks/vercel';
import { checkChannel, parseFeed, channelIdFromPage, isChannelLink, runYoutubeWatchTool } from '../../../src/youtube/channelWatch';
import { useSchedule } from '../../../src/schedule/store';
import { classifyTool } from '../../../src/services/tools/toolPolicy';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';

it('reads the API a web app calls from a HAR file, folding ids and leaving out static files', () => {
  const har = { log: { entries: [
    { request: { method: 'GET', url: 'https://api.shop.com/v1/items/123?page=2' }, response: { status: 200, content: { text: '{"id":123,"tags":["a"],"price":{"cents":5}}' } } },
    { request: { method: 'GET', url: 'https://api.shop.com/v1/items/456' }, response: { status: 404, content: { text: 'nope' } } },
    { request: { method: 'POST', url: 'https://api.shop.com/v1/cart', postData: { text: '{"item":1,"qty":2}' } }, response: { status: 201 } },
    { request: { method: 'GET', url: 'https://cdn.shop.com/app.js' }, response: { status: 200 } },
  ] } };
  const eps = harEndpoints(har);
  expect(eps).toHaveLength(2);
  expect(eps[0]).toMatchObject({ method: 'GET', path: '/v1/items/{id}', calls: 2, statuses: [200, 404], query: ['page'], response: '{id: number, tags: string[], price: {cents: number}}' });
  expect(eps[1]).toMatchObject({ method: 'POST', body: '{item: number, qty: number}' });
  expect(formatEndpoints(eps)).toContain('GET https://api.shop.com/v1/items/{id}  (2 calls, status 200/404)');
  expect(pathPattern('/users/3f2a9c1e-1111-2222-3333-444455556666/posts')).toBe('/users/{id}/posts');
  expect(pathPattern('/settings/notification-preferences-page/items/aB3dE5fG7hI9jK1lM3nO')).toBe('/settings/notification-preferences-page/items/{id}');
});

it('decodes tokens and opaque strings, and turns JSON into types', () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: 'me', exp: 1700000000 })}.sig`;
  expect(decodeString(jwt)).toMatch(/JWT \(read, not verified\)[\s\S]*"sub":"me"[\s\S]*Expires 2023-11-14/);
  expect(decodeString('aGVsbG8gd29ybGQ=')).toBe('Base64 text: hello world');
  expect(decodeString('48656c6c6f')).toContain('Hex text: Hello');
  expect(decodeString('a%20b')).toBe('URL-decoded: a b');
  expect(decodeString('1700000000')).toContain('Unix time: 2023-11-14');
  expect(jsonToTypes({ id: 1, user: { name: 'a' }, tags: ['x'] })).toBe('interface User {\n  name: string;\n}\n\ninterface Root {\n  id: number;\n  user: User;\n  tags: string[];\n}');
});

it('tells a file type from its first bytes and lists its readable strings', () => {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, ...Buffer.from('IHDR-hello-world'), 0, 1]);
  const out = fileInfo(bytes);
  expect(out).toContain('Type: PNG image');
  expect(out).toContain('IHDR-hello-world');
});

it('Vercel status reads deployments with the saved token and says plainly when there is none', async () => {
  expect(await vercelStatus({}, { token: null })).toMatch(/No Vercel token/);
  const fetcher = jest.fn(async (_url: string, _init: { headers: Record<string, string> }) => ({ ok: true, status: 200, json: async () => ({ deployments: [{ name: 'site', readyState: 'READY', target: 'production', createdAt: 1000, url: 'site-abc.vercel.app', meta: { githubCommitMessage: 'Fix nav\nmore' } }] }) }));
  const out = await vercelStatus({ project: 'site' }, { token: 't', fetcher });
  expect(fetcher.mock.calls[0][0]).toBe('https://api.vercel.com/v6/deployments?limit=8&app=site');
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer t');
  expect(out).toMatch(/^site: READY \(production\), .* "Fix nav" https:\/\/site-abc\.vercel\.app$/);
  expect(formatDeployments([])).toBe('No deployments found.');
  expect(classifyTool('vercel_status')).toBe('network');
  expect(classifyTool('reverse_engineer')).toBe('read');
});

const FEED = (ids: string[]) => `<feed>${ids.map((id) => `<entry><yt:videoId>${id}</yt:videoId><title>Video ${id} &amp; more</title><published>2026-12-01</published></entry>`).join('')}</feed>`;
const PAGE = '<script>var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?v=x","languageCode":"en"}],"audioTracks":[]}}};</script>';

it('a channel watch records what is there first, then makes notes for new videos only', async () => {
  expect(isChannelLink('@veritasium')).toBe(true);
  expect(isChannelLink('https://www.youtube.com/watch?v=abc')).toBe(false);
  expect(channelIdFromPage('"channelId":"UCHnyfMqiRRG1u-2MsSQLbXA"')).toBe('UCHnyfMqiRRG1u-2MsSQLbXA');
  expect(parseFeed(FEED(['aaaaaaaaaaa']))[0].title).toBe('Video aaaaaaaaaaa & more');
  let feed = FEED(['aaaaaaaaaaa']);
  const fetcher = jest.fn(async (url: string) => ({ ok: true, text: async () => (url.includes('/@') ? '"channelId":"UCHnyfMqiRRG1u-2MsSQLbXA"' : url.includes('feeds') ? feed : url.includes('/watch') ? PAGE : '<transcript><text start="1" dur="1">Hi</text></transcript>') }));
  const ask = jest.fn(async () => 'Point one');
  const first = await checkChannel({ link: '@chan', prompt: '' }, { fetcher, ask });
  expect(first.text).toMatch(/Now watching/);
  expect(ask).not.toHaveBeenCalled();
  const same = await checkChannel({ link: '@chan', lastText: first.lastText, prompt: '' }, { fetcher, ask });
  expect(same.text).toBeUndefined();
  feed = FEED(['bbbbbbbbbbb', 'aaaaaaaaaaa']);
  const next = await checkChannel({ link: '@chan', lastText: first.lastText, prompt: 'Focus on tools' }, { fetcher, ask });
  expect(next.text).toContain('New video: Video bbbbbbbbbbb & more (https://www.youtube.com/watch?v=bbbbbbbbbbb)\nPoint one');
  expect(JSON.parse(next.lastText).seen).toEqual(['bbbbbbbbbbb', 'aaaaaaaaaaa']);
  expect(fetcher.mock.calls.filter(([u]) => String(u).includes('/@'))).toHaveLength(1); // the channel id is kept
});

it('the watch tool saves a daily YouTube task', () => {
  expect(runYoutubeWatchTool({ channel: 'not a channel' })).toMatch(/Give a YouTube channel link/);
  const out = runYoutubeWatchTool({ channel: 'https://www.youtube.com/@veritasium', time: '07:30' });
  expect(out).toContain('every day at 07:30');
  const task = useSchedule.getState().tasks.find((t) => t.kind === 'youtube');
  expect(task).toMatchObject({ url: 'https://www.youtube.com/@veritasium', hour: 7, minute: 30, repeat: 'daily' });
  expect(AVAILABLE_TOOLS.map((t) => t.id)).toEqual(expect.arrayContaining(['watch_youtube_channel', 'vercel_status', 'reverse_engineer']));
});
