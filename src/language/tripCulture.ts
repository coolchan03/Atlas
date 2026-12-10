import type { Season, TravelMode } from './tripPlanner';

/**
 * Culture and history notes for the trip planner and the language board. Each note names its
 * topic (what it is about) rather than a source, and is kept to general, well-known points.
 * Written by an AI, not checked by locals or a historian yet: treat them as starting points.
 */
export interface CultureNote {
  topic: string;
  text: string;
  /** Only shown for trips starting in this season. */
  season?: Season;
  /** Only shown for trips by this travel mode. */
  mode?: TravelMode;
  /** Checked by a native speaker or a historian. Not set yet on any note, so each one is labelled "Needs a native check". */
  checked?: boolean;
}

/** Notes for a whole country's language, by phrase-card language code. */
const LANGUAGE_NOTES: Record<string, CultureNote[]> = {
  'de-DE': [
    { topic: 'Formal address', text: 'Use "Sie" with strangers and officials, and "du" with friends and young people.' },
    { topic: 'Tipping', text: 'Round up the bill, or leave about 5 to 10 percent. Say the total you want to pay when the server asks.' },
    { topic: 'Shop hours', text: 'Most shops close on Sundays, and many close early on Saturdays. Check hours before you go.' },
    { topic: 'Train etiquette', text: 'Many long-distance trains have a quiet zone. Keep phone calls out of it.', mode: 'train' },
    { topic: 'Advent', text: 'Advent is the four weeks before Christmas. Many homes and towns mark each week with a candle or light.', season: 'winter' },
    { topic: 'Christmas markets', text: 'Weihnachtsmärkte sell food and gifts. Glühwein, hot spiced wine, is served in mugs, often with a deposit.', season: 'winter' },
  ],
  'es-ES': [
    { topic: 'Meal times', text: 'Lunch is often between 2 and 4 pm, and dinner starts late, often after 9 pm.' },
    { topic: 'Tipping', text: 'Tipping is small. Rounding up the bill is common and enough in most places.' },
    { topic: 'Greetings', text: 'Friends often greet each other with a kiss on the cheek. Shaking hands is normal with new people.' },
    { topic: 'Christmas Eve', text: 'Nochebuena, 24 December, is usually the big family dinner.', season: 'winter' },
  ],
  'fr-FR': [
    { topic: 'Greetings in shops', text: 'Say "bonjour" when you enter a shop or café, and "au revoir" when you leave.' },
    { topic: 'Tipping', text: 'Service is included in the bill. Leaving a few coins is a kind gesture, not a requirement.' },
    { topic: 'Shop hours', text: 'Many shops close at lunch and on Sundays. Check hours before you go.' },
    { topic: 'Christmas Eve', text: 'The réveillon, the evening of 24 December, is the main family meal.', season: 'winter' },
  ],
  'ja-JP': [
    { topic: 'Bowing', text: 'A slight bow is a common greeting. You do not need to match a deep bow exactly.' },
    { topic: 'Tipping', text: 'Tipping is not customary, and it may be politely refused.' },
    { topic: 'Train etiquette', text: 'Trains are usually quiet. Set your phone to silent and avoid talking on it.', mode: 'train' },
    { topic: 'Winter', text: 'Christmas is mostly a season of lights and gifts here, not a public holiday.', season: 'winter' },
  ],
};

/** Notes about one destination city (lowercase key): its history and its own traditions. */
const DESTINATION_NOTES: Record<string, CultureNote[]> = {
  frankfurt: [
    { topic: 'History', text: 'The Kaiserdom cathedral in Frankfurt was the place where Holy Roman Emperors were crowned, from 1562 to 1792.' },
    { topic: 'Christmas market', text: 'The Christkindlesmarkt on the Römerberg square is a long-running Christmas market in the old town.', season: 'winter' },
  ],
};

/**
 * The notes for a trip, or for the language board: language notes filtered by season and mode,
 * then the city's own notes. Pass no city to get only the language notes.
 */
export function cultureNotesFor(
  language: string,
  opts: { city?: string; season?: Season; mode?: TravelMode } = {},
): CultureNote[] {
  const keep = (n: CultureNote) =>
    (!n.season || n.season === opts.season) && (!n.mode || n.mode === opts.mode);
  const city = (opts.city ?? '').trim().toLowerCase();
  return [...(LANGUAGE_NOTES[language] ?? []), ...(city ? DESTINATION_NOTES[city] ?? [] : [])].filter(keep);
}
