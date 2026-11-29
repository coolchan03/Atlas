/** The AI's story and game tools: start a story, roll dice that cannot be re-rolled, change the state with checks, and read the state back. */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { brief, newStory, roll, update, type Story } from './engine';

const find = (id: unknown): { art: Artifact; story: Story } => {
  const art = useArtifacts.getState().get(String(id ?? ''));
  if (!art || art.kind !== 'other' || !art.title.startsWith('Story: ')) throw new Error(`There is no story with the id "${String(id)}".`);
  return { art, story: JSON.parse(art.data) as Story };
};
const save = (art: Artifact, s: Story, note: string): void => { useArtifacts.getState().update(art.id, { data: JSON.stringify(s), note }); };

export const STORY_TOOLS: ToolSpec[] = [
  { name: 'story_new', description: 'Start an interactive story or game with state kept by code: location, health, stats, inventory, quests and facts. Then narrate; use story_roll for chance and story_update after each scene.', tags: ['story', 'game', 'role play', 'adventure', 'text adventure', 'rpg', 'interactive fiction', 'dungeon', 'campaign', 'dice'],
    input: { title: { type: 'string', description: 'Story name', required: true, maxLength: 60 }, premise: { type: 'string', description: 'The setting and situation', required: true, maxLength: 500 }, genre: { type: 'string', description: 'adventure, mystery, fantasy, sci-fi...' }, location: { type: 'string', description: 'Where the player starts' }, stats: { type: 'object', description: 'Stat name to modifier, such as {"strength": 2, "wit": 1}' }, maxHp: { type: 'integer', description: 'Starting health (default 10)', min: 1, max: 100 } },
    output: 'The story id and its state.', permissions: ['compute'],
    run: (a) => { const s = newStory(a as never); const art = useArtifacts.getState().create({ kind: 'other', title: `Story: ${s.title}`, data: JSON.stringify(s) }); return { id: art.id, state: brief(s) }; } },
  { name: 'story_roll', description: 'Roll a die for a chance event (default d20 plus a stat against a difficulty). The result is final: narrate it, do not re-roll. Critical success and failure are the top and bottom of the die.', tags: ['dice', 'roll', 'chance', 'skill check', 'random', 'story', 'game'],
    input: { id: { type: 'string', description: 'The story id', required: true }, stat: { type: 'string', description: 'Stat to add' }, difficulty: { type: 'integer', description: 'Number to beat (default just over half the die)', min: 1, max: 120 }, sides: { type: 'integer', description: 'Die sides (default 20)', min: 2, max: 100 } },
    output: 'The die, the total, the difficulty and the outcome.', permissions: ['compute'],
    run: (a) => { const { art, story } = find(a.id); const r = roll(story, { sides: a.sides, stat: a.stat, difficulty: a.difficulty }); if ('error' in r) throw new Error(r.error); save(art, r.story, 'roll'); const { story: _s, ...result } = r; return result; } },
  { name: 'story_update', description: 'Record what happened in a scene: new location, health change (negative for harm), items gained or lost, facts established, quests added or completed, a one-line note. Invalid changes (losing an item the player lacks, healing from zero) are refused with the reason.', tags: ['story', 'game', 'inventory', 'health', 'quest', 'update state', 'track'],
    input: { id: { type: 'string', description: 'The story id', required: true }, location: { type: 'string', description: 'New location' }, hp: { type: 'integer', description: 'Health change', min: -100, max: 100 }, addItems: { type: 'array', description: 'Items gained', items: { type: 'string' } }, removeItems: { type: 'array', description: 'Items lost or used', items: { type: 'string' } }, flags: { type: 'object', description: 'Facts established, name to value' }, addQuests: { type: 'array', description: 'New quests', items: { type: 'string' } }, completeQuests: { type: 'array', description: 'Quest numbers completed', items: { type: 'integer' } }, note: { type: 'string', description: 'One line of what happened', maxLength: 200 } },
    output: 'The new state.', permissions: ['compute'],
    run: (a) => { const { art, story } = find(a.id); const r = update(story, a); if ('error' in r) throw new Error(r.error); save(art, r.story, 'scene'); return { state: brief(r.story), notes: r.notes }; } },
  { name: 'story_state', description: 'Read the current state of a story (use it when resuming a story or if you are unsure of what the player has).', tags: ['story', 'game', 'resume', 'state', 'where was I'],
    input: { id: { type: 'string', description: 'The story id', required: true } }, output: 'The state in a few lines.', permissions: ['compute'],
    run: (a) => ({ state: brief(find(a.id).story) }) },
];
