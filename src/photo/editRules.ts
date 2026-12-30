/**
 * What the photo editor will not repaint: undressing or sexual changes to a picture. The pictures it edits are often of
 * real people, who did not agree to that. Pure.
 */
const REFUSED = /\b(nude|nudity|naked|undress(ed|ing)?|topless|nsfw|porn\w*|sex|sexual|sexy|lingerie|breasts?|nipples?|genitals?|stripped|see[- ]through|without (any )?(clothes|clothing|a shirt)|(remove|take off) (the |her |his |their )?(clothes|clothing|shirt|dress|top|pants|trousers|skirt|swimsuit|underwear))\b/i;

export function editRefusal(words: string): string | null {
  return REFUSED.test(words) ? 'The photo editor does not undress people or make sexual changes to pictures.' : null;
}
