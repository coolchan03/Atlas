import { validatePublicUrl } from '../tools/urlSafety';

/** A web address the browser may open: https (http is upgraded), never a private network. */
export function normalizeBrowseUrl(raw: string): string {
  const checked = validatePublicUrl(raw);
  if (!checked.allowed || !checked.url) {
    if (checked.code === 'private') throw new Error('That address is on a private network, so the browser cannot open it.');
    if (checked.code === 'scheme') throw new Error('Only web addresses (http or https) can be opened.');
    throw new Error('That is not a web address.');
  }
  return checked.url;
}
