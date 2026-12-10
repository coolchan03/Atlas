/**
 * Style presets for the built-in composer: jazz, vaporwave, eerie fog, the seasons and holidays.
 * Each style is plain data (tempo, scale, chords, rhythm), so a new one needs no new code. Every tune is original:
 * no famous melody is used, only the feel (bells for Christmas, a slow waltz for winter, and so on).
 */
import { composeFromSpec, seedFor } from './arrange';
import type { Extra, StyleSpec } from './styleTypes';
import { randomTitle } from './titles';
import type { MusicNote } from './types';

export type { StyleSpec };

export type StyleMood =
  | 'focus' | 'film' | 'electro' | 'jazz' | 'vaporwave' | 'eerie' | 'bossa' | 'lofi' | 'noir' | 'space' | 'rain' | 'spa' | 'campfire' | 'chiptune' | 'western'
  | 'spring' | 'summer' | 'fall' | 'winter'
  | 'thanksgiving' | 'halloween' | 'christmas' | 'newyear' | 'valentines' | 'easter' | 'july4' | 'stpatricks' | 'lunarnewyear' | 'cincodemayo'
  | 'italian' | 'frenchcafe' | 'tiki' | 'tavern' | 'shanty' | 'carnival'
  | 'twenties' | 'fifties' | 'surf' | 'disco' | 'retro80s' | 'pop' | 'rock' | 'funk' | 'reggae' | 'country' | 'blues' | 'classical' | 'lullaby' | 'march' | 'edm' | 'hiphop'
  | 'metal' | 'ska' | 'techno' | 'house' | 'trap' | 'soul' | 'gospel' | 'flamenco' | 'tango' | 'waltz' | 'bluegrass' | 'cyberpunk' | 'fantasy' | 'afrobeat' | 'dreampop' | 'ocean' | 'sunrise' | 'cute';


const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PENTATONIC = [0, 2, 4, 7, 9, 0, 2];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const PHRYGIAN_DOMINANT = [0, 1, 4, 5, 7, 8, 10];
const BLUES = [0, 3, 5, 6, 7, 10, 12];

const TRIAD = [0, 2, 4];
const SEVENTH = [0, 2, 4, 6];
const NINTH = [0, 2, 4, 6, 8];

export const STYLES: Record<StyleMood, StyleSpec> = {
  cute: { label: 'Cute and happy', group: 'Moods and genres', sound: 'keys', bpm: 126, beatsPerBar: 4, scale: MAJOR, progression: [0, 4, 5, 3, 0, 4, 5, 0], chord: TRIAD, tune: 'arp', density: 12, swing: 0.06, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  focus: { label: 'Focus', group: 'Moods and genres', sound: 'band', bpm: 84, beatsPerBar: 4, scale: MAJOR, progression: [0, 4, 5, 3, 0, 5, 3, 4], chord: TRIAD, tune: 'sparse', density: 2, swing: 0, bass: 'root', perc: 'none', padGain: 0.14 },
  film: { label: 'Cinematic', group: 'Moods and genres', sound: 'band', bpm: 76, beatsPerBar: 4, scale: MINOR, progression: [0, 5, 3, 4, 0, 3, 5, 4], chord: TRIAD, tune: 'sparse', density: 2, swing: 0, bass: 'drone', perc: 'soft', padGain: 0.2 },
  electro: { label: 'Electronic', group: 'Moods and genres', sound: 'band', bpm: 118, beatsPerBar: 4, scale: DORIAN, progression: [0, 5, 3, 4, 0, 5, 6, 4], chord: SEVENTH, tune: 'arp', density: 8, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.12 },
  jazz: { label: 'Jazz', group: 'Moods and genres', sound: 'epiano', bpm: 120, beatsPerBar: 4, scale: DORIAN, progression: [1, 4, 0, 5, 1, 4, 0, 0], chord: SEVENTH, tune: 'walk', density: 6, swing: 0.34, bass: 'walk', perc: 'swing', padGain: 0.13 },
  vaporwave: { label: 'Vaporwave', group: 'Moods and genres', sound: 'ambient', bpm: 64, beatsPerBar: 4, scale: MAJOR, progression: [0, 5, 3, 4, 0, 5, 1, 4], chord: NINTH, tune: 'sparse', density: 3, swing: 0, bass: 'root', perc: 'soft', padGain: 0.2 },
  eerie: { label: 'Eerie fog', group: 'Moods and genres', sound: 'ambient', bpm: 62, beatsPerBar: 4, scale: PHRYGIAN, progression: [0, 1, 0, 5, 0, 1, 4, 1], chord: [0, 1, 3], tune: 'sparse', density: 2, swing: 0, bass: 'drone', perc: 'industrial', padGain: 0.17 },
  spring: { label: 'Spring', group: 'Seasons and holidays', sound: 'keys', bpm: 104, beatsPerBar: 4, scale: PENTATONIC, progression: [0, 3, 4, 0, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.15 },
  summer: { label: 'Summer', group: 'Seasons and holidays', sound: 'synth', bpm: 112, beatsPerBar: 4, scale: LYDIAN, progression: [0, 4, 5, 3, 0, 4, 1, 3], chord: SEVENTH, tune: 'walk', density: 8, swing: 0.12, bass: 'pulse', perc: 'four', padGain: 0.16 },
  fall: { label: 'Fall', group: 'Seasons and holidays', sound: 'keys', bpm: 76, beatsPerBar: 4, scale: DORIAN, progression: [0, 5, 3, 4, 0, 5, 1, 4], chord: SEVENTH, tune: 'arp', density: 8, swing: 0, bass: 'root', perc: 'none', padGain: 0.2 },
  winter: { label: 'Winter', group: 'Seasons and holidays', sound: 'bell', bpm: 72, beatsPerBar: 3, scale: MAJOR, progression: [0, 5, 3, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 6, swing: 0, bass: 'root', perc: 'none', padGain: 0.14 },
  thanksgiving: { label: 'Thanksgiving', group: 'Seasons and holidays', sound: 'guitar', bpm: 84, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'root', perc: 'none', padGain: 0.18 },
  halloween: { label: 'Halloween', group: 'Seasons and holidays', sound: 'bell', bpm: 96, beatsPerBar: 4, scale: HARMONIC_MINOR, progression: [0, 0, 5, 4, 0, 0, 5, 4], chord: TRIAD, tune: 'walk', density: 4, swing: 0.1, bass: 'pulse', perc: 'industrial', padGain: 0.16 },
  christmas: { label: 'Christmas', group: 'Seasons and holidays', sound: 'bell', bpm: 100, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 0, 4, 0, 5, 3, 0], chord: TRIAD, tune: 'walk', density: 4, swing: 0, bass: 'root', perc: 'sleigh', padGain: 0.14 },
  newyear: { label: 'New Year', group: 'Seasons and holidays', sound: 'synth', bpm: 124, beatsPerBar: 4, scale: MAJOR, progression: [0, 4, 5, 3, 0, 4, 5, 3], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.16 },
  valentines: { label: 'Valentine', group: 'Seasons and holidays', sound: 'keys', bpm: 66, beatsPerBar: 3, scale: MINOR, progression: [0, 5, 3, 4, 0, 5, 1, 4], chord: SEVENTH, tune: 'walk', density: 3, swing: 0, bass: 'root', perc: 'none', padGain: 0.18 },
  bossa: { label: 'Bossa nova', group: 'Moods and genres', sound: 'guitar', bpm: 108, beatsPerBar: 4, scale: DORIAN, progression: [1, 4, 0, 5, 1, 4, 0, 0], chord: SEVENTH, tune: 'walk', density: 4, swing: 0.08, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  lofi: { label: 'Lo-fi chill', group: 'Moods and genres', sound: 'epiano', bpm: 76, beatsPerBar: 4, scale: DORIAN, progression: [1, 4, 0, 5, 1, 4, 0, 3], chord: SEVENTH, tune: 'sparse', density: 4, swing: 0.2, bass: 'root', perc: 'swing', padGain: 0.16 },
  noir: { label: 'Noir detective', group: 'Moods and genres', sound: 'epiano', bpm: 70, beatsPerBar: 4, scale: HARMONIC_MINOR, progression: [0, 5, 1, 4, 0, 3, 1, 4], chord: SEVENTH, tune: 'sparse', density: 3, swing: 0.25, bass: 'walk', perc: 'swing', padGain: 0.15 },
  space: { label: 'Space', group: 'Moods and genres', sound: 'ambient', bpm: 60, beatsPerBar: 4, scale: LYDIAN, progression: [0, 4, 0, 5, 0, 4, 1, 4], chord: NINTH, tune: 'sparse', density: 2, swing: 0, bass: 'drone', perc: 'none', padGain: 0.2 },
  rain: { label: 'Rainy day', group: 'Moods and genres', sound: 'keys', bpm: 66, beatsPerBar: 4, scale: MINOR, progression: [0, 5, 3, 4, 0, 5, 3, 4], chord: SEVENTH, tune: 'arp', density: 4, swing: 0, bass: 'root', perc: 'none', padGain: 0.17 },
  spa: { label: 'Spa and calm', group: 'Moods and genres', sound: 'ambient', bpm: 60, beatsPerBar: 4, scale: PENTATONIC, progression: [0, 3, 0, 4, 0, 3, 0, 4], chord: TRIAD, tune: 'sparse', density: 2, swing: 0, bass: 'drone', perc: 'none', padGain: 0.2 },
  campfire: { label: 'Campfire', group: 'Moods and genres', sound: 'guitar', bpm: 90, beatsPerBar: 4, scale: MIXOLYDIAN, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'root', perc: 'none', padGain: 0.14 },
  chiptune: { label: '8-bit game', group: 'Moods and genres', sound: 'synth', bpm: 138, beatsPerBar: 4, scale: MAJOR, progression: [0, 5, 3, 4, 0, 5, 1, 4], chord: TRIAD, tune: 'arp', density: 16, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.1 },
  western: { label: 'Western', group: 'Moods and genres', sound: 'guitar', bpm: 84, beatsPerBar: 4, scale: BLUES, progression: [0, 0, 3, 0, 4, 3, 0, 0], chord: TRIAD, tune: 'sparse', density: 3, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  easter: { label: 'Easter', group: 'Seasons and holidays', sound: 'bell', bpm: 108, beatsPerBar: 4, scale: PENTATONIC, progression: [0, 3, 4, 0, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  july4: { label: 'Fourth of July', group: 'Seasons and holidays', sound: 'organ', bpm: 116, beatsPerBar: 4, scale: MAJOR, progression: [0, 4, 0, 3, 0, 4, 5, 0], chord: TRIAD, tune: 'walk', density: 8, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.18 },
  stpatricks: { label: "St. Patrick's Day", group: 'Seasons and holidays', sound: 'guitar', bpm: 112, beatsPerBar: 6, scale: MIXOLYDIAN, progression: [0, 6, 0, 3, 0, 6, 3, 0], chord: TRIAD, tune: 'walk', density: 6, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  lunarnewyear: { label: 'Lunar New Year', group: 'Seasons and holidays', sound: 'bell', bpm: 104, beatsPerBar: 4, scale: PENTATONIC, progression: [0, 3, 4, 0, 0, 3, 4, 0], chord: TRIAD, tune: 'walk', density: 8, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.14 },
  cincodemayo: { label: 'Cinco de Mayo', group: 'Seasons and holidays', sound: 'guitar', bpm: 124, beatsPerBar: 6, scale: PHRYGIAN_DOMINANT, progression: [0, 0, 3, 0, 4, 3, 0, 0], chord: TRIAD, tune: 'walk', density: 6, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.14 },
  italian: { label: 'Italian restaurant', group: 'Places and settings', sound: 'guitar', bpm: 116, beatsPerBar: 6, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'walk', density: 6, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  frenchcafe: { label: 'French cafe', group: 'Places and settings', sound: 'keys', bpm: 96, beatsPerBar: 3, scale: MAJOR, progression: [1, 4, 0, 5, 1, 4, 0, 0], chord: SEVENTH, tune: 'walk', density: 3, swing: 0, bass: 'pulse', perc: 'none', padGain: 0.15 },
  tiki: { label: 'Tiki lounge', group: 'Places and settings', sound: 'bell', bpm: 100, beatsPerBar: 4, scale: PENTATONIC, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: SEVENTH, tune: 'walk', density: 4, swing: 0.15, bass: 'pulse', perc: 'soft', padGain: 0.15 },
  tavern: { label: 'Medieval tavern', group: 'Places and settings', sound: 'guitar', bpm: 108, beatsPerBar: 6, scale: DORIAN, progression: [0, 6, 0, 3, 0, 6, 3, 0], chord: [0, 4], tune: 'walk', density: 6, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.14 },
  shanty: { label: 'Pirate sea shanty', group: 'Places and settings', sound: 'guitar', bpm: 102, beatsPerBar: 6, scale: DORIAN, progression: [0, 6, 0, 3, 0, 6, 3, 0], chord: TRIAD, tune: 'arp', density: 6, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.14 },
  carnival: { label: 'Carnival', group: 'Places and settings', sound: 'organ', bpm: 132, beatsPerBar: 3, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'walk', density: 6, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.14 },
  twenties: { label: '1920s', group: 'Eras and genres', sound: 'keys', bpm: 150, beatsPerBar: 4, scale: MAJOR, progression: [0, 0, 3, 0, 4, 4, 0, 0], chord: SEVENTH, tune: 'walk', density: 8, swing: 0.28, bass: 'pulse', perc: 'swing', padGain: 0.12 },
  fifties: { label: '1950s', group: 'Eras and genres', sound: 'epiano', bpm: 96, beatsPerBar: 4, scale: MAJOR, progression: [0, 5, 3, 4, 0, 5, 3, 4], chord: TRIAD, tune: 'walk', density: 6, swing: 0.2, bass: 'pulse', perc: 'backbeat', padGain: 0.15 },
  surf: { label: 'Surf rock', group: 'Eras and genres', sound: 'guitar', bpm: 148, beatsPerBar: 4, scale: HARMONIC_MINOR, progression: [0, 0, 3, 3, 4, 4, 0, 0], chord: TRIAD, tune: 'arp', density: 16, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.12 },
  disco: { label: 'Disco', group: 'Eras and genres', sound: 'synth', bpm: 118, beatsPerBar: 4, scale: DORIAN, progression: [0, 3, 1, 4, 0, 3, 1, 4], chord: SEVENTH, tune: 'walk', density: 8, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.14 },
  retro80s: { label: 'Retro 80s synth', group: 'Eras and genres', sound: 'synth', bpm: 112, beatsPerBar: 4, scale: MINOR, progression: [0, 5, 2, 6, 0, 5, 2, 6], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.18 },
  pop: { label: 'Pop', group: 'Eras and genres', sound: 'keys', bpm: 108, beatsPerBar: 4, scale: MAJOR, progression: [0, 4, 5, 3, 0, 4, 5, 3], chord: TRIAD, tune: 'walk', density: 8, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.16 },
  rock: { label: 'Rock', group: 'Eras and genres', sound: 'overdrive', bpm: 128, beatsPerBar: 4, scale: MIXOLYDIAN, progression: [0, 6, 3, 0, 0, 6, 3, 4], chord: [0, 4], tune: 'walk', density: 8, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.2 },
  funk: { label: 'Funk', group: 'Eras and genres', sound: 'epiano', bpm: 104, beatsPerBar: 4, scale: DORIAN, progression: [0, 0, 3, 0, 0, 0, 3, 4], chord: SEVENTH, tune: 'walk', density: 8, swing: 0.1, bass: 'pulse', perc: 'backbeat', padGain: 0.12 },
  reggae: { label: 'Reggae', group: 'Eras and genres', sound: 'organ', bpm: 78, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 0, 4], chord: TRIAD, tune: 'sparse', density: 4, swing: 0, bass: 'root', perc: 'offbeat', padGain: 0.14 },
  country: { label: 'Country', group: 'Eras and genres', sound: 'guitar', bpm: 112, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.14 },
  blues: { label: 'Blues', group: 'Eras and genres', sound: 'guitar', bpm: 92, beatsPerBar: 4, scale: BLUES, progression: [0, 0, 0, 0, 3, 3, 0, 4], chord: SEVENTH, tune: 'walk', density: 6, swing: 0.3, bass: 'walk', perc: 'swing', padGain: 0.14 },
  classical: { label: 'Classical', group: 'Eras and genres', sound: 'keys', bpm: 84, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 4, 0, 5, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 8, swing: 0, bass: 'root', perc: 'none', padGain: 0.14 },
  lullaby: { label: 'Lullaby', group: 'Eras and genres', sound: 'bell', bpm: 66, beatsPerBar: 3, scale: PENTATONIC, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'sparse', density: 3, swing: 0, bass: 'root', perc: 'none', padGain: 0.12 },
  march: { label: 'March', group: 'Eras and genres', sound: 'organ', bpm: 116, beatsPerBar: 4, scale: MAJOR, progression: [0, 0, 3, 3, 4, 4, 0, 0], chord: TRIAD, tune: 'walk', density: 4, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.18 },
  edm: { label: 'Dance and EDM', group: 'Eras and genres', sound: 'synth', bpm: 128, beatsPerBar: 4, scale: MINOR, progression: [0, 5, 2, 6, 0, 5, 2, 6], chord: TRIAD, tune: 'arp', density: 16, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.16 },
  metal: { label: 'Heavy metal', group: 'Eras and genres', sound: 'overdrive', bpm: 156, beatsPerBar: 4, scale: PHRYGIAN, progression: [0, 0, 1, 0, 0, 5, 1, 0], chord: [0, 4], tune: 'walk', density: 8, swing: 0, bass: 'pulse', perc: 'backbeat', padGain: 0.2 },
  ska: { label: 'Ska', group: 'Eras and genres', sound: 'organ', bpm: 160, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 4, 0, 0, 3, 4, 0], chord: TRIAD, tune: 'walk', density: 8, swing: 0, bass: 'walk', perc: 'offbeat', padGain: 0.14 },
  techno: { label: 'Techno', group: 'Eras and genres', sound: 'synth', bpm: 132, beatsPerBar: 4, scale: MINOR, progression: [0, 0, 5, 0, 0, 0, 6, 5], chord: TRIAD, tune: 'arp', density: 16, swing: 0, bass: 'pulse', perc: 'four', padGain: 0.12 },
  house: { label: 'House', group: 'Eras and genres', sound: 'synth', bpm: 124, beatsPerBar: 4, scale: DORIAN, progression: [0, 3, 5, 4, 0, 3, 5, 4], chord: SEVENTH, tune: 'arp', density: 8, swing: 0.05, bass: 'pulse', perc: 'four', padGain: 0.15 },
  trap: { label: 'Trap beat', group: 'Eras and genres', sound: 'bell', bpm: 140, beatsPerBar: 4, scale: MINOR, progression: [0, 0, 5, 5, 3, 3, 4, 4], chord: TRIAD, tune: 'sparse', density: 3, swing: 0, bass: 'root', perc: 'backbeat', padGain: 0.14 },
  soul: { label: 'Soul and R&B', group: 'Eras and genres', sound: 'epiano', bpm: 84, beatsPerBar: 4, scale: DORIAN, progression: [0, 3, 4, 0, 5, 3, 1, 4], chord: SEVENTH, tune: 'walk', density: 4, swing: 0.12, bass: 'walk', perc: 'backbeat', padGain: 0.16 },
  gospel: { label: 'Gospel', group: 'Eras and genres', sound: 'organ', bpm: 78, beatsPerBar: 6, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'walk', density: 6, swing: 0, bass: 'root', perc: 'soft', padGain: 0.2 },
  flamenco: { label: 'Flamenco', group: 'Eras and genres', sound: 'guitar', bpm: 126, beatsPerBar: 6, scale: PHRYGIAN_DOMINANT, progression: [0, 6, 5, 4, 0, 6, 5, 4], chord: TRIAD, tune: 'arp', density: 12, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.12 },
  tango: { label: 'Tango', group: 'Eras and genres', sound: 'keys', bpm: 66, beatsPerBar: 4, scale: HARMONIC_MINOR, progression: [0, 4, 0, 3, 5, 4, 0, 0], chord: TRIAD, tune: 'walk', density: 4, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.16 },
  waltz: { label: 'Waltz', group: 'Eras and genres', sound: 'keys', bpm: 96, beatsPerBar: 3, scale: MAJOR, progression: [0, 3, 4, 0, 5, 3, 4, 0], chord: TRIAD, tune: 'walk', density: 3, swing: 0, bass: 'root', perc: 'none', padGain: 0.15 },
  bluegrass: { label: 'Bluegrass', group: 'Eras and genres', sound: 'guitar', bpm: 148, beatsPerBar: 4, scale: MAJOR, progression: [0, 3, 0, 4, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 12, swing: 0, bass: 'pulse', perc: 'soft', padGain: 0.12 },
  afrobeat: { label: 'Afrobeat', group: 'Eras and genres', sound: 'epiano', bpm: 112, beatsPerBar: 4, scale: DORIAN, progression: [0, 0, 3, 3, 0, 0, 4, 3], chord: SEVENTH, tune: 'walk', density: 8, swing: 0.1, bass: 'pulse', perc: 'offbeat', padGain: 0.13 },
  dreampop: { label: 'Dream pop', group: 'Eras and genres', sound: 'ambient', bpm: 100, beatsPerBar: 4, scale: LYDIAN, progression: [0, 4, 5, 3, 0, 4, 5, 3], chord: SEVENTH, tune: 'arp', density: 8, swing: 0, bass: 'root', perc: 'soft', padGain: 0.2 },
  cyberpunk: { label: 'Cyberpunk', group: 'Moods and genres', sound: 'synth', bpm: 98, beatsPerBar: 4, scale: MINOR, progression: [0, 5, 3, 6, 0, 5, 3, 4], chord: SEVENTH, tune: 'sparse', density: 3, swing: 0, bass: 'pulse', perc: 'industrial', padGain: 0.16 },
  sunrise: { label: 'Sunrise', group: 'Moods and genres', sound: 'keys', bpm: 80, beatsPerBar: 4, scale: PENTATONIC, progression: [0, 3, 4, 0, 0, 3, 4, 0], chord: TRIAD, tune: 'arp', density: 6, swing: 0, bass: 'root', perc: 'none', padGain: 0.16 },
  fantasy: { label: 'Fantasy quest', group: 'Places and settings', sound: 'bell', bpm: 92, beatsPerBar: 6, scale: DORIAN, progression: [0, 6, 0, 3, 0, 6, 3, 0], chord: TRIAD, tune: 'arp', density: 6, swing: 0, bass: 'root', perc: 'soft', padGain: 0.16 },
  ocean: { label: 'Under the sea', group: 'Places and settings', sound: 'ambient', bpm: 58, beatsPerBar: 4, scale: LYDIAN, progression: [0, 4, 0, 5, 0, 4, 1, 4], chord: NINTH, tune: 'sparse', density: 2, swing: 0, bass: 'drone', perc: 'none', padGain: 0.2 },
  hiphop: { label: 'Boom bap beat', group: 'Eras and genres', sound: 'epiano', bpm: 90, beatsPerBar: 4, scale: DORIAN, progression: [0, 0, 3, 3, 0, 0, 4, 3], chord: SEVENTH, tune: 'sparse', density: 4, swing: 0.2, bass: 'pulse', perc: 'backbeat', padGain: 0.14 },
};

export const isStyleMood = (mood: string): mood is StyleMood => mood in STYLES;


/** How each style plays its chords, where it differs from the bar length. */
const COMP: Partial<Record<StyleMood, StyleSpec['comp']>> = {
  focus: 'sustain', film: 'sustain', electro: 'stabs', jazz: 'swingcomp', lofi: 'swingcomp', noir: 'swingcomp', blues: 'swingcomp', bossa: 'bossa', funk: 'stabs', disco: 'stabs', edm: 'stabs', reggae: 'offbeat',
  rock: 'eighths', surf: 'eighths', summer: 'eighths', pop: 'arp', retro80s: 'arp', chiptune: 'arp', cute: 'arp', spring: 'arp', newyear: 'arp', classical: 'alberti',
  country: 'strum', campfire: 'strum', western: 'strum', thanksgiving: 'strum', frenchcafe: 'oompah', march: 'oompah', fifties: 'strum', tiki: 'offbeat', cincodemayo: 'jig',
  metal: 'eighths', ska: 'offbeat', techno: 'stabs', house: 'stabs', trap: 'sustain', soul: 'swingcomp', gospel: 'sustain', flamenco: 'strum', tango: 'stabs', bluegrass: 'strum', afrobeat: 'stabs', dreampop: 'arp', cyberpunk: 'stabs', sunrise: 'arp', fantasy: 'arp', ocean: 'sustain',
};

/** The instrument for each part where the style is not simply one instrument for everything. */
const BAND: Partial<Record<StyleMood, StyleSpec['band']>> = {
  focus: { melody: 'piano', pad: 'pad', bass: 'bass' }, film: { melody: 'piano', pad: 'pad', bass: 'bass' }, electro: { melody: 'saw', pad: 'saw', bass: 'bass' },
  // Piano plays the chords and the tune, over a walking upright bass and swung drums: the sound of a jazz trio.
  jazz: { melody: 'piano', pad: 'piano', bass: 'bass' }, lofi: { melody: 'epiano', pad: 'epiano', bass: 'bass' }, noir: { melody: 'epiano', pad: 'pad', bass: 'bass' },
  bossa: { melody: 'pluck', pad: 'pluck', bass: 'bass' }, funk: { melody: 'saw', pad: 'epiano', bass: 'bass' }, disco: { melody: 'saw', pad: 'epiano', bass: 'bass' },
  rock: { melody: 'driven', pad: 'driven', bass: 'bass' }, surf: { melody: 'pluck', pad: 'pluck', bass: 'bass' }, country: { melody: 'pluck', pad: 'pluck', bass: 'bass' },
  blues: { melody: 'pluck', pad: 'epiano', bass: 'bass' }, reggae: { melody: 'pluck', pad: 'organ', bass: 'bass' }, retro80s: { melody: 'saw', pad: 'pad', bass: 'bass' },
  edm: { melody: 'saw', pad: 'saw', bass: 'bass' }, pop: { melody: 'piano', pad: 'pad', bass: 'bass' }, classical: { melody: 'piano', pad: 'piano', bass: 'bass' },
  twenties: { melody: 'piano', pad: 'piano', bass: 'bass' }, fifties: { melody: 'epiano', pad: 'piano', bass: 'bass' }, italian: { melody: 'pluck', pad: 'pluck', bass: 'bass' },
  cincodemayo: { melody: 'pluck', pad: 'pluck', bass: 'bass' }, christmas: { melody: 'bell', pad: 'pad', bass: 'bass' }, winter: { melody: 'bell', pad: 'pad', bass: 'bass' },
  halloween: { melody: 'bell', pad: 'pad', bass: 'bass' }, chiptune: { melody: 'saw', pad: 'saw', bass: 'bass' }, cute: { melody: 'marimba', pad: 'pad', bass: 'bass' }, summer: { melody: 'saw', pad: 'epiano', bass: 'bass' },
  march: { melody: 'organ', pad: 'organ', bass: 'bass' }, carnival: { melody: 'bell', pad: 'organ', bass: 'bass' },
  metal: { melody: 'driven', pad: 'driven', bass: 'bass' }, ska: { melody: 'pluck', pad: 'organ', bass: 'bass' }, techno: { melody: 'saw', pad: 'saw', bass: 'bass' }, house: { melody: 'saw', pad: 'epiano', bass: 'bass' },
  trap: { melody: 'bell', pad: 'pad', bass: 'bass' }, soul: { melody: 'epiano', pad: 'organ', bass: 'bass' }, gospel: { melody: 'organ', pad: 'organ', bass: 'bass' }, flamenco: { melody: 'pluck', pad: 'pluck', bass: 'bass' },
  tango: { melody: 'accordion', pad: 'piano', bass: 'bass' }, waltz: { melody: 'violin', pad: 'piano', bass: 'bass' }, bluegrass: { melody: 'banjo', pad: 'pluck', bass: 'bass' }, afrobeat: { melody: 'pluck', pad: 'organ', bass: 'bass' },
  dreampop: { melody: 'epiano', pad: 'warmpad', bass: 'bass' }, cyberpunk: { melody: 'saw', pad: 'pad', bass: 'bass' }, sunrise: { melody: 'piano', pad: 'pad', bass: 'bass' }, fantasy: { melody: 'harp', pad: 'pad', bass: 'bass' }, ocean: { melody: 'glasspad', pad: 'pad', bass: 'bass' },
  tavern: { melody: 'pluck', pad: 'pluck', bass: 'bass' }, shanty: { melody: 'pluck', pad: 'organ', bass: 'bass' },
};

/** Extra players for each style: the jazz band, for one, has a saxophone answering the piano, a vibraphone and a muted trumpet, not just piano, bass and drums. */
const x = (voice: Extra['voice'], kind: Extra['kind']): Extra => ({ voice, kind });
const EXTRAS: Partial<Record<StyleMood, Extra[]>> = {
  jazz: [x('sax', 'answer'), x('vibes', 'sparkle'), x('trumpet', 'swell')],
  noir: [x('sax', 'answer'), x('vibes', 'sparkle'), x('cello', 'swell')],
  bossa: [x('flute', 'answer'), x('vibes', 'sparkle'), x('cello', 'swell')],
  blues: [x('harmonica', 'answer'), x('organ', 'swell')],
  lofi: [x('vibes', 'sparkle'), x('flute', 'answer'), x('warmpad', 'swell')],
  focus: [x('harp', 'sparkle'), x('cello', 'swell')],
  film: [x('violin', 'answer'), x('horn', 'swell'), x('glock', 'sparkle')],
  classical: [x('violin', 'answer'), x('flute', 'sparkle'), x('cello', 'swell')],
  spa: [x('flute', 'answer'), x('harp', 'sparkle'), x('choir', 'swell')],
  rain: [x('musicbox', 'sparkle'), x('cello', 'swell')],
  space: [x('glasspad', 'swell'), x('bell', 'sparkle')],
  electro: [x('synthpluck', 'sparkle'), x('glasspad', 'swell')],
  rock: [x('organ', 'swell'), x('driven', 'answer')],
  campfire: [x('harmonica', 'answer'), x('banjo', 'sparkle')],
  country: [x('banjo', 'answer'), x('harmonica', 'sparkle')],
  western: [x('harmonica', 'answer'), x('horn', 'swell')],
  christmas: [x('glock', 'sparkle'), x('choir', 'swell'), x('harp', 'answer')],
  winter: [x('musicbox', 'sparkle'), x('choir', 'swell')],
  tiki: [x('steeldrum', 'answer'), x('marimba', 'sparkle')],
  frenchcafe: [x('accordion', 'answer'), x('clarinet', 'sparkle')],
  italian: [x('accordion', 'swell'), x('violin', 'answer')],
  twenties: [x('clarinet', 'answer'), x('trumpet', 'sparkle')],
  funk: [x('trumpet', 'answer'), x('sax', 'sparkle')],
  disco: [x('violin', 'swell'), x('trumpet', 'sparkle')],
  reggae: [x('sax', 'answer'), x('horn', 'swell')],
  lullaby: [x('musicbox', 'sparkle'), x('harp', 'swell')],
  vaporwave: [x('sax', 'answer'), x('glasspad', 'swell')],
  eerie: [x('choir', 'swell'), x('glock', 'sparkle')],
  metal: [x('driven', 'answer'), x('organ', 'swell')],
  ska: [x('trumpet', 'answer'), x('sax', 'swell')],
  techno: [x('synthpluck', 'sparkle'), x('glasspad', 'swell')],
  house: [x('vibes', 'sparkle'), x('glasspad', 'swell')],
  trap: [x('synthpluck', 'sparkle'), x('glasspad', 'swell')],
  soul: [x('sax', 'answer'), x('choir', 'swell')],
  gospel: [x('choir', 'swell'), x('piano', 'answer')],
  flamenco: [x('violin', 'answer'), x('cello', 'swell')],
  tango: [x('violin', 'answer'), x('cello', 'swell')],
  waltz: [x('flute', 'sparkle'), x('cello', 'swell')],
  bluegrass: [x('harmonica', 'answer'), x('violin', 'sparkle')],
  afrobeat: [x('trumpet', 'answer'), x('marimba', 'sparkle'), x('sax', 'swell')],
  dreampop: [x('glasspad', 'swell'), x('glock', 'sparkle')],
  cyberpunk: [x('glasspad', 'swell'), x('synthpluck', 'sparkle')],
  sunrise: [x('flute', 'answer'), x('harp', 'sparkle')],
  fantasy: [x('flute', 'answer'), x('horn', 'swell'), x('glock', 'sparkle')],
  ocean: [x('glasspad', 'swell'), x('bell', 'sparkle')],
};

/** The style with its chord pattern, band and extra players filled in. */
export const specFor = (mood: StyleMood): StyleSpec => ({ ...STYLES[mood], comp: STYLES[mood].comp ?? COMP[mood], band: STYLES[mood].band ?? BAND[mood], extras: STYLES[mood].extras ?? EXTRAS[mood] });

/** A seeded 16-bar tune in one of the styles above, with the band it was written for. The same prompt always makes the same tune. */
export type Energy = 'calm' | 'medium' | 'lively';
const ENERGY: Record<Energy, { tempo: number; density: number }> = { calm: { tempo: 0.86, density: -1 }, medium: { tempo: 1, density: 0 }, lively: { tempo: 1.14, density: 1 } };

/**
 * A seeded 16-bar tune in one of the styles above, with the band it was written for. The same prompt always makes the same tune;
 * a different `variant` makes another tune in the same style, and `energy` slows or speeds the tempo and thins or fills the melody.
 */
export function composeStyled(prompt: string, mood: StyleMood, opts: { variant?: number; energy?: Energy; /** Random numbers for the title (a test passes a fixed one). */ random?: () => number } = {}): { title: string; bpm: number; notes: MusicNote[]; band?: StyleSpec['band'] } {
  const { variant = 0, energy = 'medium', random } = opts;
  const base = specFor(mood);
  const spec = { ...base, bpm: Math.max(60, Math.min(165, Math.round(base.bpm * ENERGY[energy].tempo))), density: Math.max(1, base.density + ENERGY[energy].density) };
  // With words from the person the title is theirs; with none, each tune gets a fresh made-up title for its style.
  const label = prompt.trim().replace(/[\r\n]+/g, ' ').slice(0, 56) || randomTitle(mood, spec.group, random);
  return { title: `${label} (${spec.label})`, bpm: spec.bpm, notes: composeFromSpec(spec, seedFor(variant ? `${prompt}#${variant}` : prompt, mood)), band: spec.band };
}
