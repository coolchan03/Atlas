import { Alert } from 'react-native';
import { chatWorkMenu } from '../../../src/chats/chatWorkMenu';
import { useProjectStore } from '../../../src/stores/projectStore';
import type { ChatLike } from '../../../src/writing/itemActions';

jest.mock('../../../src/writing/projectActions', () => ({
  ...jest.requireActual('../../../src/writing/projectActions'),
  startWritingBook: jest.fn(async () => 'Writing has started.'),
}));

const chat = (over: Partial<ChatLike> = {}): ChatLike => ({
  title: 'Plot ideas', projectId: 'p1', messages: [{ role: 'user', content: 'Idea' }], ...over,
});

const pressButton = (label: string) =>
  jest.spyOn(Alert, 'alert').mockImplementation(((_t: string, _m: string, buttons: Array<{ text: string; onPress?: () => void }>) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  }) as never);

afterEach(() => jest.restoreAllMocks());

it('starts the project book when Write a book is pressed and says that it uses the project files and chats', () => {
  const { startWritingBook } = require('../../../src/writing/projectActions');
  const alert = pressButton('Write a book');
  chatWorkMenu(chat());
  expect(alert.mock.calls[0][1]).toMatch(/uses the project's files and chats/);
  expect(alert.mock.calls[0][1]).toMatch(/story bible/);
  expect(startWritingBook).toHaveBeenCalledWith('p1');
});

it('starts a book in a new Writing project from what was discussed in a chat outside a project', () => {
  const { startWritingBook } = require('../../../src/writing/projectActions');
  useProjectStore.setState({ projects: [] });
  const alert = pressButton('Write a book');
  chatWorkMenu(chat({
    projectId: undefined, title: 'Plot ideas',
    messages: [{ role: 'user', content: 'A fox who steals lanterns.' }, { role: 'assistant', content: 'The last lantern is the moon.' }],
  }));
  expect(alert.mock.calls[0][1]).toMatch(/uses what you discussed in this chat/);
  const project = useProjectStore.getState().projects[0];
  expect(project).toMatchObject({ name: 'Plot ideas', kind: 'writing' });
  expect(startWritingBook).toHaveBeenCalledWith(project.id, expect.stringContaining('Me: A fox who steals lanterns.'));
  expect(startWritingBook).toHaveBeenCalledWith(project.id, expect.stringContaining('Shelly: The last lantern is the moon.'));
});

it('still refuses a book for a locked or empty chat outside a project', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  useProjectStore.setState({ projects: [] });
  chatWorkMenu(chat({ projectId: undefined, pinVerifier: 'v' }));
  expect(alert).toHaveBeenCalledWith('Summarise or write a book', 'Unlock the chat first.');
  chatWorkMenu(chat({ projectId: undefined, messages: [] }));
  expect(alert).toHaveBeenCalledWith('Summarise or write a book', expect.stringMatching(/Move the chat into a project/));
  expect(useProjectStore.getState().projects).toHaveLength(0);
});
