/** The AI's review-card tool: make cards from a saved document or graph, or from cards it writes itself, and say how many are due. */
import { useArtifacts } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import type { Graph } from '../graph/graph';
import { cardsFromDocument, cardsFromGraph } from './cards';
import { dueNow, useCards } from './store';

export const CARD_TOOLS: ToolSpec[] = [
  { name: 'cards_add', description: 'Make review cards (spaced repetition) so the person remembers something: from a saved document (a card for each section and each "term: meaning" line), from a knowledge graph, or from cards you write yourself (front and back). Also says how many cards are due now.', tags: ['flashcards', 'review', 'spaced repetition', 'remember', 'quiz me', 'study', 'memorize', 'cards', 'revise'],
    input: { from: { type: 'string', description: 'document, graph or own', required: true, enum: ['document', 'graph', 'own'] }, id: { type: 'string', description: 'The document id (document)' }, deck: { type: 'string', description: 'Deck name (own)', maxLength: 60 }, cards: { type: 'array', description: 'Cards you write: {front, back} (own)', items: { type: 'object', properties: { front: { type: 'string', required: true }, back: { type: 'string', required: true } } } } },
    output: 'How many cards were made and how many are due.', permissions: ['compute'],
    run: (a) => {
      const store = useCards.getState();
      let added = 0;
      if (a.from === 'document') {
        const art = useArtifacts.getState().get(String(a.id ?? ''));
        if (!art || art.kind !== 'document') throw new Error('There is no document with that id.');
        added = store.add(`Document "${art.title.slice(0, 40)}"`, 'document', cardsFromDocument((JSON.parse(art.data) as { text: string }).text, art.title));
      } else if (a.from === 'graph') {
        const art = useArtifacts.getState().find({ kind: 'graph' })[0];
        if (!art) throw new Error('There is no knowledge graph yet.');
        added = store.add(`Knowledge graph "${art.title.slice(0, 40)}"`, 'graph', cardsFromGraph(JSON.parse(art.data) as Graph));
      } else {
        const list = Array.isArray(a.cards) ? a.cards.slice(0, 40) : [];
        if (!list.length) throw new Error('Give the cards to make: [{front, back}].');
        added = store.add(String(a.deck ?? 'My cards').slice(0, 60), 'own', list);
      }
      return { added, due: dueNow().length, note: added ? 'The person can review them under Settings, then Review cards.' : 'No new cards: nothing usable was found, or they already exist.' };
    } },
];
