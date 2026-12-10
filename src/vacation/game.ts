/**
 * The two trip games, as plain state: matching a word to its emoji, and typing the word for an emoji. The screen only shows the state
 * and sends taps; the shuffle is passed in, so a round can be tested exactly.
 */
import { isRightAnswer, type VacationWord } from './words';

export type Shuffle = <T>(items: T[]) => T[];

export const shuffleRandom: Shuffle = (items) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** One tile of the matching game: an emoji, or a word. Its id is the index of its word in the round, so a pair matches when the ids are equal. */
export interface MatchTile { id: number; label: string }
export type MatchSide = 'emoji' | 'word';

export interface MatchState {
  emojis: MatchTile[];
  words: MatchTile[];
  /** The tile tapped first, waiting for its pair. */
  picked: { side: MatchSide; id: number } | null;
  matched: number[];
  wrong: number;
  /** What the last tap did, for the screen to show. */
  last: 'right' | 'wrong' | null;
}

export function startMatch(words: VacationWord[], count: number, shuffle: Shuffle = shuffleRandom): MatchState {
  const round = shuffle(words).slice(0, count).map((w, id) => ({ ...w, id }));
  return {
    emojis: shuffle(round.map((w) => ({ id: w.id, label: w.emoji }))),
    words: shuffle(round.map((w) => ({ id: w.id, label: w.t }))),
    picked: null, matched: [], wrong: 0, last: null,
  };
}

/** Taps a tile. Tapping a second tile on the other side checks the pair; tapping a tile on the same side again changes the choice. */
export function tapTile(state: MatchState, side: MatchSide, id: number): MatchState {
  if (state.matched.includes(id) || state.picked?.side === side && state.picked.id === id) return state;
  if (!state.picked || state.picked.side === side) return { ...state, picked: { side, id }, last: null };
  if (state.picked.id === id) return { ...state, matched: [...state.matched, id], picked: null, last: 'right' };
  return { ...state, picked: null, wrong: state.wrong + 1, last: 'wrong' };
}

export const matchDone = (state: MatchState): boolean => state.matched.length === state.emojis.length;

/** The word and its emoji for one round of the picture game. */
export function pictureRound(words: VacationWord[], shuffle: Shuffle = shuffleRandom): VacationWord {
  return shuffle(words)[0];
}

export type PictureAnswer = { right: true } | { right: false; answer: string };

export function checkPicture(word: VacationWord, typed: string): PictureAnswer {
  return isRightAnswer(typed, word) ? { right: true } : { right: false, answer: word.t };
}
