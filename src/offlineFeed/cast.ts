/**
 * The invented people of an offline feed. Each one has a home subreddit, a personality, a way of interacting
 * and a goal. Picked at random, so every feed has a different cast. Everything here is fiction.
 */
export interface CastMember {
  handle: string;
  subreddit: string;
  personality: string;
  interaction: string;
  goal: string;
}

export const SUBREDDITS: readonly string[] = [
  'r/AskTheOdd', 'r/Overheard', 'r/HomeFixes', 'r/SmallTownNews', 'r/BudgetKitchen', 'r/RetroGaming',
  'r/Birdwatch', 'r/FilmCameras', 'r/Bicycles', 'r/SciFiWriting', 'r/PersonalFinance', 'r/DogTraining',
  'r/Woodworking', 'r/Astronomy', 'r/LanguageLearning', 'r/CampingGear',
];

export const PERSONALITIES: readonly string[] = [
  'helpful', 'nice', 'cold', 'cynical', 'enthusiastic', 'anxious', 'blunt', 'sarcastic', 'shy', 'know-it-all',
];

export const INTERACTIONS: readonly string[] = [
  'typical user', 'troll who provokes', 'attention seeker', 'strict admin who judges harshly',
  'newcomer asking basics', 'debater who argues every point', 'lurker who rarely posts',
];

export const GOALS: readonly string[] = [
  'get a practical answer', 'start an argument', 'collect upvotes', 'enforce the rules',
  'share a discovery', 'vent a frustration', 'find people like them', 'show off a project',
];

const HANDLE_PARTS = ['hollow', 'brass', 'quiet', 'marsh', 'velvet', 'tin', 'north', 'pale', 'copper', 'lantern', 'river', 'static'];
const HANDLE_TAILS = ['fox', 'moth', 'wren', 'otter', 'owl', 'pike', 'lynx', 'crow', 'heron', 'badger', 'vole', 'finch'];

const pick = <T>(items: readonly T[], random: () => number): T =>
  items[Math.min(items.length - 1, Math.floor(random() * items.length))];

/** An invented account name such as u/copper_otter42. Numbers keep the names from repeating. */
export function invent(random: () => number): string {
  const n = Math.floor(random() * 90) + 10;
  return `u/${pick(HANDLE_PARTS, random)}_${pick(HANDLE_TAILS, random)}${n}`;
}

/** One random person. `random` returns a number in [0, 1). */
export function pickCastMember(random: () => number = Math.random): CastMember {
  return {
    handle: invent(random),
    subreddit: pick(SUBREDDITS, random),
    personality: pick(PERSONALITIES, random),
    interaction: pick(INTERACTIONS, random),
    goal: pick(GOALS, random),
  };
}

/** A random group of people. Handles are unique within the group. */
export function pickCast(count = 5, random: () => number = Math.random): CastMember[] {
  const cast: CastMember[] = [];
  const handles = new Set<string>();
  // The attempt limit keeps a constant or unlucky `random` from looping forever; the group is then just smaller.
  for (let attempts = 0; cast.length < count && attempts < count * 20; attempts++) {
    const member = pickCastMember(random);
    if (handles.has(member.handle)) continue;
    handles.add(member.handle);
    cast.push(member);
  }
  return cast;
}

/** One line describing a person, for the model's prompt. */
export const describeMember = (m: CastMember): string =>
  `${m.handle} (${m.subreddit}; personality: ${m.personality}; style: ${m.interaction}; goal: ${m.goal})`;
