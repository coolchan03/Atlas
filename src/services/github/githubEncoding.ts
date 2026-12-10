/** UTF-8 text to and from the base64 that GitHub's file API uses. Pure. */

export function encodeUtf8Base64(text: string): string {
  return btoa(unescape(encodeURIComponent(text)));
}

/** GitHub wraps base64 in line breaks; they are removed before decoding. */
export function decodeUtf8Base64(encoded: string): string {
  return decodeURIComponent(escape(atob(encoded.replace(/\s+/g, ''))));
}

/** Branch names contain slashes that must stay as path separators in GitHub URLs. */
export const encodeRefPath = (ref: string): string => ref.split('/').map(encodeURIComponent).join('/');
