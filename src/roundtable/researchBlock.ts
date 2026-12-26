/** The prompt block for one role. Other roles' sources never appear here. */
import type { RoundtableSource } from './types';

export function researchBlock(sources: RoundtableSource[] | undefined, requested: boolean | undefined): string {
  if (sources?.length) {
    const lines = sources.map((source, index) => {
      const link = source.url ? ` ${source.url}` : '';
      const snippet = source.snippet ? ` — ${source.snippet}` : '';
      return `[${index + 1}] ${source.title}.${link}${snippet}`;
    });
    return `Research sources found only for you (cite as [1], [2] beside claims; never cite a source not listed here):\n${lines.join('\n')}`;
  }
  if (requested) return 'No research sources are available for your side. Do not claim you searched and do not invent citations.';
  return '';
}
