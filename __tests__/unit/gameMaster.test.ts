import { DEFAULT_AGENTS, useAgentStore } from '../../src/stores/agentStore';
import { toolsForConversation } from '../../src/services/tools/chatTools';
import { AVAILABLE_TOOLS } from '../../src/services/tools/registry';

describe('game master agent', () => {
  const gm = DEFAULT_AGENTS.find((a) => a.id === 'game-master');

  it('is a hidden specialist with the dice, memory and character sheet tools, all real tools', () => {
    expect(gm?.hidden).toBe(true);
    expect(gm?.enabledTools).toEqual(['roll_dice', 'remember', 'game_sheet']);
    for (const id of gm!.enabledTools!) expect(AVAILABLE_TOOLS.some((t) => t.id === id)).toBe(true);
  });

  it('keeps the dice rules and the stay-in-story rule in its prompt', () => {
    expect(gm?.systemPrompt).toContain('roll_dice');
    expect(gm?.systemPrompt).toContain('Never change a roll');
    expect(gm?.systemPrompt).toContain('remember');
  });

  it('reaches an install that already ran, because it is a new default', () => {
    const agents = useAgentStore.getState().agents;
    expect(agents.some((a) => a.id === 'game-master')).toBe(true);
    expect(toolsForConversation({ agentId: 'game-master' } as never)).toEqual(expect.arrayContaining(['roll_dice', 'remember']));
  });
});
