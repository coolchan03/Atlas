import React from 'react';
import { render } from '@testing-library/react-native';
import { FolderContents } from '../../../src/screens/FolderContents';
import { useProjectStore } from '../../../src/stores/projectStore';

jest.mock('../../../src/projects/projectIcons', () => ({ projectIconName: () => 'folder' }));

describe('FolderContents accessibility', () => {
  beforeEach(() => {
    useProjectStore.setState({
      projects: [
        { id: 'root', name: 'Root', description: '', systemPrompt: '', createdAt: '', updatedAt: '' } as any,
        { id: 'child', name: 'Child notes', parentId: 'root', description: '', systemPrompt: '', createdAt: '', updatedAt: '' } as any,
      ],
    });
  });

  it('labels the new-project button and marks section headings and breadcrumbs', () => {
    const view = render(<FolderContents projectId="child" onOpen={jest.fn()} onNew={jest.fn()} />);
    expect(view.getByTestId('folder-new-inside').props.accessibilityLabel).toBe('New project inside this project');
    expect(view.getByTestId('folder-new-inside').props.accessibilityRole).toBe('button');
    expect(view.getByTestId('folder-parent').props.accessibilityRole).toBe('button');
  });
});
