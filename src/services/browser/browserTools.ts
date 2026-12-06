/** The browse_* tools the model calls. Each one delegates to browserService; this file only shapes arguments and replies. */
import { navigationRef } from '../../utils/navigationRef';
import { confirm } from '../../atlasTools/deviceTools';
import { browserService, normalizeBrowseUrl } from './browserService';
import { formatSnapshot } from './pageSnapshot';
import { withActivity } from '../agentActivity';

const requestOpen = (url: string): void => {
  if (!navigationRef.isReady()) throw new Error('Atlas cannot open the browser right now. Ask the person to open Atlas and try again.');
  navigationRef.navigate('Browser', { url });
};

/** One line for the activity log. Typed text is never logged: it can be a card number or a password. */
function browserSummary(name: string, args: Record<string, unknown>): string {
  if (name === 'browse_open') return String(args.url ?? '');
  if (name === 'browse_type') return `typed into [${String(args.id ?? '?')}]`;
  if (name === 'browse_click') return `pressed [${String(args.id ?? '?')}]`;
  return 'read the page';
}

export function runBrowserTool(name: string, args: Record<string, unknown>): Promise<string> {
  return withActivity({ area: 'browser', tool: name, summary: browserSummary(name, args), run: () => dispatchBrowserTool(name, args) });
}

async function dispatchBrowserTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'browse_open': {
      const raw = String(args.url ?? '').trim();
      if (!raw) throw new Error('Missing required parameter: url');
      const snap = await browserService.open(normalizeBrowseUrl(raw), requestOpen);
      return formatSnapshot(snap);
    }
    case 'browse_read':
      return formatSnapshot(await browserService.read());
    case 'browse_click': {
      const id = Number(args.id);
      if (!Number.isInteger(id)) throw new Error('Give the number of the thing to press, from the page you read.');
      return browserService.click(id, confirm);
    }
    case 'browse_type': {
      const id = Number(args.id);
      if (!Number.isInteger(id)) throw new Error('Give the number of the field to type into, from the page you read.');
      const submit = args.submit === true || args.submit === 'true';
      return browserService.type({ id, text: String(args.text ?? ''), submit }, confirm);
    }
    default:
      throw new Error(`Unknown browser tool: ${name}`);
  }
}
