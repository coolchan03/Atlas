/** Tool ids known to the app, shared without importing the whole tool registry. */
let provider: (() => string[]) | undefined;
let cached: string[] | undefined;
export function registerToolIdProvider(fn: () => string[]): void { provider = fn; cached = undefined; }
export function knownToolIds(): string[] {
  if (cached) return cached;
  try { cached = provider ? provider() : []; } catch { cached = []; }
  return cached;
}
