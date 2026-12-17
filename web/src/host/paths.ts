/** Path normalising for the web host file layer. Pure, so it is tested without a browser. */

/**
 * Picker URIs arrive percent-encoded, but the app also builds file:// addresses from raw paths. A path that still has a
 * raw space or non-ASCII letter was never encoded, so its % signs are part of the file name ("100%25 done.pdf") and stay.
 */
export const looksPercentEncoded = (s: string): boolean => /%[0-9a-f]{2}/i.test(s) && !/[\s\u0080-\uffff]/.test(s);

export const norm = (p: string): string => {
  let s = p.replace(/^file:\/\//, '').replace(/\\/g, '/');
  if (looksPercentEncoded(s)) {
    try {
      s = decodeURI(s);
    } catch {
      /* keep raw */
    }
  }
  const parts: string[] = [];
  for (const seg of s.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return '/' + parts.join('/');
};
