import { installNativeBoundary } from '../../harness/nativeBoundary';

jest.mock('../../../src/services/rag', () => ({
  APP_OWNED_DOC_DIR: 'rag-docs',
  ragService: {
    saveProjectNote: jest.fn(), getDocumentsByProject: jest.fn(async () => []), indexDocument: jest.fn(),
  },
}));

import RNFS from 'react-native-fs';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { ragService } from '../../../src/services/rag';
import { saveReportToProject } from '../../../src/services/researchReportStorage';

describe('research report export privacy boundary', () => {
  beforeEach(() => {
    installNativeBoundary({ fs: true });
    useProjectStore.setState({ projects: [{ id: 'project', name: 'Project', description: '', systemPrompt: '', createdAt: '', updatedAt: '' } as any] });
    useChatStore.setState({ conversations: [] });
    jest.clearAllMocks();
  });

  it('does not write or index report text when the source chat is missing', async () => {
    await expect(saveReportToProject('project', 'deleted-chat', {
      id: 'report', role: 'assistant', content: 'PRIVATE_REPORT_SENTINEL', timestamp: 1,
    })).rejects.toThrow(/source chat is unavailable/);

    expect(RNFS.writeFile).not.toHaveBeenCalled();
    expect(ragService.indexDocument).not.toHaveBeenCalled();
  });

  it('does not copy protected chat content into a plaintext project index', async () => {
    useChatStore.setState({ conversations: [{
      id: 'protected-chat', title: 'Protected', messages: [], projectId: 'project', pinVerifier: 'pin', createdAt: '', updatedAt: '',
    } as any] });

    await expect(saveReportToProject('project', 'protected-chat', {
      id: 'report', role: 'assistant', content: 'PRIVATE_REPORT_SENTINEL', timestamp: 1,
    })).rejects.toThrow(/protected chat cannot be saved into a plain-text project/);

    expect(RNFS.writeFile).not.toHaveBeenCalled();
    expect(ragService.indexDocument).not.toHaveBeenCalled();
  });
});
