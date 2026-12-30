/**
 * The Atlas agent's own workspace: the original Atlas emergency screen, Off-Grid Mode and the Offline Library, kept together
 * under the built-in Atlas specialist agent instead of in Atlantis's main navigation (UI/UX spec part 2).
 *
 * Pure data, so it is tested without rendering. Every entry opens an existing screen that works with no internet: the
 * emergency features are moved, not rewritten. Tools that were on the old hub but have nothing to do with preparedness
 * (journal, roundtable, radio...) are listed in MOVED_TO_TOOLS and stay reachable from the Tools launcher and Home.
 */

export interface AtlasEntry {
  /** Route in the root stack. */
  route: string;
  label: string;
  sub: string;
  icon: string;
  /** Shown only on devices that have the sensor (the compass). */
  needs?: 'compass';
  /** Draws in the theme's error colour: the first thing to reach for in an emergency. */
  urgent?: boolean;
}

export interface AtlasSection { id: string; title: string; entries: AtlasEntry[] }

/** The Atlas agent's id in the agent store; Atlas ships with the app and cannot be deleted. */
export const ATLAS_AGENT_ID = 'atlas';

export const ATLAS_SECTIONS: AtlasSection[] = [
  {
    id: 'emergency', title: 'Emergency',
    entries: [
      { route: 'Emergency', label: 'Emergency', sub: 'Bleeding, CPR, burns, water and more, step by step', icon: 'alert-octagon', urgent: true },
      { route: 'SurvivalManual', label: 'Survival manual', sub: 'Water, fire, shelter, food and plants', icon: 'book-open' },
      { route: 'DrugReference', label: 'Drug labels', sub: 'Use, dose, warnings and interactions, kept for offline reading', icon: 'activity' },
      { route: 'FieldGuides', label: 'Field guides', sub: 'Identify plants, animals and hazards', icon: 'feather' },
      { route: 'FieldCalc', label: 'Field calculators', sub: 'Water, rations, distances and doses', icon: 'hash' },
    ],
  },
  {
    id: 'navigate', title: 'Find your way',
    entries: [
      { route: 'Maps', label: 'Maps', sub: 'Offline maps, GPS and saved places', icon: 'map' },
      { route: 'Compass', label: 'Compass', sub: 'Works with no signal', icon: 'compass', needs: 'compass' },
      { route: 'Trail', label: 'Trail', sub: 'Record a walk and follow it back with no signal', icon: 'navigation' },
    ],
  },
  {
    id: 'talk', title: 'Talk to people',
    entries: [
      { route: 'Phrases', label: 'Phrases', sub: 'Show or speak useful phrases in 10+ languages', icon: 'globe' },
      { route: 'Translator', label: 'Translator', sub: 'Text, speech, conversation or a picture, on the device', icon: 'repeat' },
    ],
  },
  {
    id: 'conditions', title: 'Conditions and instruments',
    entries: [
      { route: 'StormWatch', label: 'Storm watch', sub: 'Is the weather turning? From the barometer', icon: 'cloud-lightning' },
      { route: 'Sensors', label: 'Sensors', sub: 'Every sensor on this device, live', icon: 'cpu' },
      { route: 'NoiseMeter', label: 'Noise meter', sub: 'Live decibel level', icon: 'volume-2' },
      { route: 'MetalDetector', label: 'Metal detector', sub: 'Magnetometer field strength', icon: 'radio' },
      { route: 'Pedometer', label: 'Step counter', sub: 'Steps and distance', icon: 'activity' },
      { route: 'Currency', label: 'Currency', sub: 'Convert money with rates kept on the device', icon: 'dollar-sign' },
    ],
  },
];

/** The Offline Library has its own card in the workspace (it shows what is downloaded), and its own screen. */
export const ATLAS_LIBRARY_ROUTE = 'OfflineLibrary';

/** Were on the old Atlas hub, but are general tools: they now live in the Tools launcher (and stay optional Home tiles). */
export const MOVED_TO_TOOLS = [
  'AskDocument', 'LongRun', 'Trip', 'Journal', 'TimeCapsule', 'Formula', 'AskNotes', 'PhotoStudio', 'PhotoEditor', 'Roundtable', 'Teams',
  'TeachBack', 'Radio',
] as const;

/** Every route the workspace opens, for tests and the search index. */
export const atlasRoutes = (): string[] => [...ATLAS_SECTIONS.flatMap((s) => s.entries.map((e) => e.route)), ATLAS_LIBRARY_ROUTE];

/** The sections for this device: drops entries whose sensor is missing and sections left empty. */
export function atlasSectionsFor(device: { hasCompass: boolean }, shown: (route: string) => boolean = () => true): AtlasSection[] {
  return ATLAS_SECTIONS
    .map((s) => ({ ...s, entries: s.entries.filter((e) => (e.needs !== 'compass' || device.hasCompass) && shown(e.route)) }))
    .filter((s) => s.entries.length > 0);
}

/** One line on the Offline Library card: how much is ready to search with no internet. */
export function librarySummary(files: Array<{ enabled: boolean }>): string {
  const on = files.filter((f) => f.enabled).length;
  if (!files.length) return 'Nothing downloaded yet. Get the Atlas packs, WikiMed or Wikipedia to read and search offline.';
  if (!on) return `${files.length} downloaded, none switched on for Atlas to search.`;
  return `${on} of ${files.length} ready to search offline.`;
}
