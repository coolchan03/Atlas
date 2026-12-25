/** Project context card: the working location and history links are visible (audit H11). */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ProjectContextCard } from '../../../src/projects/ProjectContextCard';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAgentStore } from '../../../src/stores/agentStore';

describe('ProjectContextCard', () => {
  const originalProjects = useProjectStore.getState().projects;

  afterEach(() => {
    useProjectStore.setState({ projects: originalProjects });
  });

  it('shows the linked repository, parent folder, default agent and history links', () => {
    const now = new Date().toISOString();
    useProjectStore.setState({
      projects: [
        { id: 'folder', name: 'Clients', kind: 'business', createdAt: now, updatedAt: now } as any,
        { id: 'p1', name: 'Acme Books', kind: 'business', parentId: 'folder', githubRepo: 'acme/books', defaultAgentId: 'accountant', createdAt: now, updatedAt: now } as any,
      ],
    });
    const agent = useAgentStore.getState().agents.find((a) => a.id === 'accountant');
    const { getByTestId, getByText } = render(<ProjectContextCard projectId="p1" />);
    expect(getByTestId('project-working-location').props.children).toBe('Linked GitHub repository: acme/books');
    expect(getByTestId('project-parent').props.children).toBe('Inside folder: Clients');
    expect(getByText(`Default agent: ${agent ? agent.name : 'Accountant'}`)).toBeTruthy();
    expect(getByTestId('project-context-chats')).toBeTruthy();
    expect(getByTestId('project-context-tasks')).toBeTruthy();
    expect(getByTestId('project-context-knowledge')).toBeTruthy();
  });

  it('states when a project has no linked repository', () => {
    const now = new Date().toISOString();
    useProjectStore.setState({ projects: [{ id: 'p2', name: 'Local', kind: 'general', createdAt: now, updatedAt: now } as any] });
    const { getByTestId } = render(<ProjectContextCard projectId="p2" />);
    expect(getByTestId('project-working-location').props.children).toBe('App workspace (no GitHub repository linked)');
  });
});
