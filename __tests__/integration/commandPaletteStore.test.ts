import { useCommandPalette } from '../../src/stores/commandPaletteStore';
import { commandHits } from '../../src/search/commandPalette';

it('persists only app navigation choices, never chat identifiers', () => {
  useCommandPalette.setState({favorites:[],recent:[]});
  const store = useCommandPalette.getState();
  store.toggle('Artifacts');
  store.visited('TaskCenter');
  store.visited('private-chat-id');
  expect(useCommandPalette.getState().favorites).toEqual(['Artifacts']);
  expect(useCommandPalette.getState().recent).toEqual(['TaskCenter']);
  expect(commandHits('', useCommandPalette.getState().favorites, useCommandPalette.getState().recent)[0].route).toBe('Artifacts');
  store.clearRecent();
  expect(useCommandPalette.getState().recent).toEqual([]);
});