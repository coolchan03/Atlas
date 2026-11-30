/** The network functions research uses (search, read a page), supplied by the tool handlers when the app starts so this module depends on nothing. */
export interface ResearchNet {
  search: (query: string) => Promise<Array<{ title: string; url: string; snippet?: string; description?: string }>>;
  read: (url: string, maxChars: number) => Promise<string>;
}
let net: ResearchNet | null = null;
export const setResearchNet = (n: ResearchNet): void => { net = n; };
export const researchNet = (): ResearchNet => { if (!net) throw new Error('Web search is not set up in this build.'); return net; };
