import {listDestinations, searchEverything} from '../../src/search/searchIndex';
const empty = {conversations: [], projects: [], models: []};
describe('app destination discovery', () => {
  it('includes formerly hidden settings and offline utilities', () => {
    const routes = listDestinations().map(d => d.route);
    for (const id of ['VoiceLab', 'CallSetup', 'BackgroundSettings', 'AssistantAccess', 'SelfCheck', 'DrugReference',
      'CpaPrep', 'Rubric', 'Pins', 'Learning', 'NoiseMeter', 'MetalDetector', 'Pedometer']) expect(routes).toContain(id);
    expect(new Set(routes).size).toBe(routes.length);
  });
  it('finds actions by common aliases', () => {
    expect(searchEverything('voice clone', empty, 20).some(h => h.route === 'VoiceLab')).toBe(true);
    expect(searchEverything('magnetometer', empty, 20).some(h => h.route === 'MetalDetector')).toBe(true);
  });
});
