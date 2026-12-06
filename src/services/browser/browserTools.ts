/** The browse_* tools the model calls. Each one delegates to browserService; this file only shapes arguments and replies. */
import { navigationRef } from '../../utils/navigationRef';
import { Alert } from 'react-native';
import { CONFIRM_TIMEOUT_MS } from '../../atlasTools/deviceTools';
import { browserService, normalizeBrowseUrl, Decision } from './browserService';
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

/**
 * Asks the person about one press or entry. No answer in two minutes counts as no. "Always on this site" is only offered
 * when the press is routine (see browserService).
 */
function askPerson(title: string, message: string, options: { allowSite: boolean }): Promise<Decision> {
  return new Promise<Decision>((resolve) => {
    const timer = setTimeout(() => resolve('deny'), CONFIRM_TIMEOUT_MS);
    const answer = (d: Decision) => { clearTimeout(timer); resolve(d); };
    const buttons = [
      { text: 'Deny', style: 'cancel' as const, onPress: () => answer('deny') },
      { text: 'Allow', onPress: () => answer('once') },
      ...(options.allowSite ? [{ text: 'Always on this site', onPress: () => answer('site') }] : []),
    ];
    Alert.alert(title, message, buttons, { cancelable: true, onDismiss: () => answer('deny') });
  });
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
      return browserService.click(id, askPerson);
    }
    case 'browse_type': {
      const id = Number(args.id);
      if (!Number.isInteger(id)) throw new Error('Give the number of the field to type into, from the page you read.');
      const submit = args.submit === true || args.submit === 'true';
      return browserService.type({ id, text: String(args.text ?? ''), submit }, askPerson);
    }
    default:
      throw new Error(`Unknown browser tool: ${name}`);
  }
}
