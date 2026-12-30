/** Finding things: gallery search and stars, journal and people search and export, and projects by name. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { GalleryScreen } from '../../../src/screens/GalleryScreen';
import { JournalScreen } from '../../../src/journal/JournalScreen';
import { PeopleScreen } from '../../../src/crm/PeopleScreen';
import { ProjectsScreen } from '../../../src/screens/ProjectsScreen';
import { useAppStore } from '../../../src/stores/appStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useGalleryPrefs } from '../../../src/gallery/galleryPrefs';
import { filterImages } from '../../../src/gallery/filterImages';
import { useJournal } from '../../../src/journal/store';
import { useContacts } from '../../../src/crm/contactStore';
import { newContact } from '../../../src/crm/contacts';
import { tableToCsv } from '../../../src/utils/tableFormat';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: mockNavigate, setOptions: jest.fn(), addListener: () => () => {} }),
  useIsFocused: () => true,
  useRoute: () => ({ params: {} }),
}));

const image = (id: string, prompt: string, day: number) => ({ id, prompt, imagePath: `/tmp/${id}.png`, width: 8, height: 8, steps: 1, seed: 1, modelId: 'm', createdAt: `2026-05-0${day}T10:00:00.000Z` });
const written = () => jest.spyOn(RNFS, 'writeFile');
const lastText = (wrote: ReturnType<typeof written>) => String(wrote.mock.calls[wrote.mock.calls.length - 1][1]);

it('searches, sorts and stars pictures, and reuses a prompt', () => {
  useAppStore.setState({ generatedImages: [image('a', 'a red fox in snow', 1), image('b', 'a blue boat', 2)], hiddenImages: [] });
  render(<GalleryScreen />);
  fireEvent.changeText(screen.getByTestId('gallery-search'), 'red fox');
  expect(screen.getByText('1')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('gallery-search'), 'giraffe');
  expect(screen.getByText('No pictures match')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('gallery-search'), 'boat');
  fireEvent.press(screen.getByTestId('gallery-item-0'));
  fireEvent.press(screen.getByTestId('gallery-star'));
  expect(useGalleryPrefs.getState().favorites).toEqual(['b']);
  fireEvent.press(screen.getByText('Info'));
  const copied = jest.spyOn(Clipboard, 'setString');
  fireEvent.press(screen.getByTestId('gallery-copy-prompt'));
  expect(copied).toHaveBeenCalledWith('a blue boat');
  fireEvent.press(screen.getByTestId('gallery-use-prompt'));
  expect(mockNavigate).toHaveBeenCalledWith('Chat', { starter: 'Draw a blue boat' });
  const view = { query: '', project: null, favoritesOnly: false, favorites: ['a'], oldestFirst: true };
  const all = useAppStore.getState().generatedImages;
  expect(filterImages(all, [], view).map((i) => i.id)).toEqual(['a', 'b']);
  expect(filterImages(all, [], { ...view, favoritesOnly: true }).map((i) => i.id)).toEqual(['a']);
});

it('searches the journal and saves every page', async () => {
  useJournal.getState().save('2026-05-01', 'Walked to the harbor', 4);
  useJournal.getState().save('2026-05-02', 'Fixed the printer', null);
  const wrote = written();
  render(<JournalScreen />);
  fireEvent.changeText(screen.getByTestId('journal-search'), 'printer');
  expect(screen.queryByTestId('journal-page-2026-05-01')).toBeNull();
  expect(screen.getByTestId('journal-page-2026-05-02')).toBeTruthy();
  fireEvent.press(screen.getByTestId('journal-export'));
  await waitFor(() => expect(screen.getByTestId('journal-note')).toHaveTextContent(/^Saved 2 pages to /));
  expect(lastText(wrote)).toContain('Walked to the harbor');
});

it('searches people and saves them as a spreadsheet file', async () => {
  useContacts.getState().add(newContact('Ana', { role: 'bakery client', everyDays: 0 }));
  useContacts.getState().add(newContact('Ben', { role: 'printer', everyDays: 0 }));
  const wrote = written();
  render(<PeopleScreen />);
  fireEvent.changeText(screen.getByTestId('people-search'), 'bakery');
  expect(screen.getByTestId('person-Ana')).toBeTruthy();
  expect(screen.queryByTestId('person-Ben')).toBeNull();
  fireEvent.press(screen.getByTestId('people-export'));
  await waitFor(() => expect(screen.getByTestId('people-saved')).toHaveTextContent(/^Saved to /));
  expect(lastText(wrote)).toContain('Ben,printer');
  // A cell that would run as a spreadsheet formula is written as text; amounts stay numbers.
  expect(tableToCsv([['=1+1', '-$40.50', '+12%', '@x']])).toBe("'=1+1,-$40.50,+12%,'@x");
});

it('sorts projects by name on request', () => {
  useProjectStore.setState({ projects: [] });
  const make = (name: string) => useProjectStore.getState().createProject({ name, description: '', systemPrompt: 'x' });
  make('Alpha');
  make('Zulu');
  useProjectStore.setState((s) => ({ projects: s.projects.map((p) => ({ ...p, updatedAt: p.name === 'Zulu' ? '2026-06-01' : '2026-01-01' })) }));
  render(<ProjectsScreen />);
  const order = () => screen.getAllByText(/^(Alpha|Zulu)$/).map((n) => n.props.children);
  expect(order()).toEqual(['Zulu', 'Alpha']);
  fireEvent.press(screen.getByTestId('projects-sort'));
  expect(order()).toEqual(['Alpha', 'Zulu']);
});
