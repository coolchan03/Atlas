/**
 * Creating a text or Markdown file inside a project from the Add menu: the person does not need another app.
 * Real screens and real storage over device boundaries only (memfs, the llama fake and sqlite backed by node:sqlite).
 */
import { installNativeBoundary, requireRTL, MB } from '../../harness/nativeBoundary';
import { doMockRealSqlite } from '../../harness/sqliteFake';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockParams: { projectId: string; name?: string } = { projectId: 'p1' };

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

describe('making a text or Markdown file in a project without another app', () => {
  it('offers both kinds in the Add menu and saves the new text file as a project document', async () => {
    const boundary = installNativeBoundary({ fs: true, llama: true, ram: { platform: 'ios', totalBytes: 8 * 1024 * MB, availBytes: 6 * 1024 * MB } });
    doMockRealSqlite();

    const React = require('react');
    const rtl = requireRTL();
    const RNFS = require('react-native-fs');
    const { useProjectStore } = require('../../../src/stores/projectStore');
    const { KnowledgeBaseScreen } = require('../../../src/screens/KnowledgeBaseScreen');
    const { ProjectDocumentScreen } = require('../../../src/screens/ProjectDocumentScreen');
    const { ragService } = require('../../../src/services/rag');

    require('../../utils/registerStores').registerStoreRefs();
    await RNFS.writeFile(`${boundary.fs!.DocumentDirectoryPath}/all-MiniLM-L6-v2-Q8_0.gguf`, 'GGUF');
    useProjectStore.setState({ projects: [{ id: 'p1', name: 'Night Ferry', description: '', systemPrompt: '', kind: 'writing', createdAt: 1, updatedAt: 1 }] });

    const kb = rtl.render(React.createElement(KnowledgeBaseScreen, {}));
    await rtl.waitFor(() => { expect(kb.queryByText('No documents yet')).not.toBeNull(); });
    rtl.fireEvent.press(kb.getByText('Add Document'));
    expect(kb.getByTestId('menu-new-markdown')).toBeTruthy();
    rtl.fireEvent.press(kb.getByTestId('menu-new-text'));
    rtl.fireEvent.changeText(kb.getByTestId('prompt-input'), 'Story bible');
    rtl.fireEvent.press(kb.getByTestId('prompt-confirm'));
    expect(mockNavigate).toHaveBeenCalledWith('ProjectDocument', { projectId: 'p1', name: 'Story bible.txt' });
    kb.unmount();

    mockParams = { projectId: 'p1', name: 'Story bible.txt' };
    const editor = rtl.render(React.createElement(ProjectDocumentScreen, {}));
    rtl.fireEvent.changeText(editor.getByTestId('project-doc-text'), '# Story bible\n\nMara keeps the lighthouse.');
    rtl.fireEvent.press(editor.getByTestId('project-doc-save'));
    await rtl.waitFor(async () => {
      const docs = await ragService.getDocumentsByProject('p1');
      expect(docs.map((d: { name: string }) => d.name)).toContain('Story bible.txt');
    }, { timeout: 6000 });
  });
});
