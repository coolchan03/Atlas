/** The translate function, supplied by the tool handlers at start-up so the translation tools depend on nothing heavy. */
export type TranslateFn = (text: string, from: string | null, to: string) => Promise<string>;
let fn: TranslateFn | null = null;
export const setTranslator = (f: TranslateFn): void => { fn = f; };
export const translator = (): TranslateFn => { if (!fn) throw new Error('Translation is not set up in this build.'); return fn; };
