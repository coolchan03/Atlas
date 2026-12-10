/**
 * The reading queue on the knowledge base screen: queued documents for the project show as PDF or Text, and the person can
 * mark one read. The queue rule is applied when a document is queued (a PDF or text, by its file name).
 * Real screen; fakes only the device boundary (the native harness).
 */
import { installNativeBoundary, requireRTL, MB } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => ({ params: { projectId: 'p1' } }),
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

it('shows the queued documents of the project as PDF or Text, and marks one read', async () => {
  installNativeBoundary({ fs: true, ram: { platform: 'ios', totalBytes: 8 * 1024 * MB, availBytes: 6 * 1024 * MB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { KnowledgeBaseScreen } = require('../../../src/screens/KnowledgeBaseScreen');
  const { useReadingQueue } = require('../../../src/researchDraft/readingQueueStore');

  useReadingQueue.setState({ items: [] });
  useReadingQueue.getState().queueImported('p1', 1, 'manual.pdf');
  useReadingQueue.getState().queueImported('p1', 2, 'field-notes.txt');
  useReadingQueue.getState().queueImported('other', 3, 'elsewhere.pdf');
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Research', description: '', systemPrompt: '', createdAt: 1, updatedAt: 1 }] });

  const view = rtl.render(React.createElement(KnowledgeBaseScreen, {}));
  await rtl.waitFor(() => { expect(view.getByTestId('reading-queue')).toBeTruthy(); });
  expect(view.getAllByTestId('reading-queue-item')).toHaveLength(2);
  expect(view.getByText('manual.pdf · PDF · To read')).toBeTruthy();
  expect(view.getByText('field-notes.txt · Text · To read')).toBeTruthy();
  expect(view.queryByText(/elsewhere\.pdf/)).toBeNull();

  rtl.fireEvent.press(view.getByTestId('reading-queue-read-doc-1'));
  expect(view.getByText('manual.pdf · PDF · Read')).toBeTruthy();
  expect(useReadingQueue.getState().items.find((i: { id: string }) => i.id === 'doc-1').status).toBe('read');
}, 20000);
