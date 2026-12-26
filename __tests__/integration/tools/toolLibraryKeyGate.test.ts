/** Opening a keyed AI tool from the Tools library waits until its key exists and opens Tools setup instead of a chat. */
import { useXSearchSettings } from '../../../src/services/tools/xSearch';

jest.mock('../../../src/shell/destinations', () => ({ go: jest.fn(), goTab: jest.fn() }));

import { go } from '../../../src/shell/destinations';
import { openLibraryItem } from '../../../src/toolsLibrary/useToolsLibrary';
import type { LibraryItem } from '../../../src/toolsLibrary/catalog';

const item = (id: string, title: string): LibraryItem => ({ id, kind: 'background', title, description: '', icon: 'search' });

beforeEach(() => {
  (go as jest.Mock).mockClear();
  useXSearchSettings.setState({ apiKey: '' });
});

afterAll(() => { useXSearchSettings.setState({ apiKey: '' }); });

it('sends a person to Tools when a keyed AI tool has no key, and starts the chat once the key is saved', () => {
  openLibraryItem(item('tool:x_search', 'Search X'));
  expect(go).toHaveBeenCalledWith('Tools');
  expect(go).not.toHaveBeenCalledWith('Chat', expect.anything());

  useXSearchSettings.setState({ apiKey: 'xai-key' });
  openLibraryItem(item('tool:x_search', 'Search X'));
  expect(go).toHaveBeenLastCalledWith('Chat', { starter: 'Use the Search X tool: ', scopedTools: ['x_search'] });
});

it('opens a free AI tool straight into a chat as before', () => {
  openLibraryItem(item('tool:calculator', 'Calculator'));
  expect(go).toHaveBeenLastCalledWith('Chat', { starter: 'Use the Calculator tool: ', scopedTools: ['calculator'] });
});
