/** Registered page reader so lower modules read web pages without importing the tool handlers. */
type PageReader = (url: string, maxChars: number) => Promise<string>;
let reader: PageReader | undefined;
export function registerWebPageReader(fn: PageReader): void { reader = fn; }
export async function readPageForTool(url: string, maxChars: number): Promise<string> {
  if (!reader) throw new Error('The web page reader is not ready.');
  return reader(url, maxChars);
}
