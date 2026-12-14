import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ProjectPreviewPane, latestChats } from '../../../src/projects/ProjectPreviewPane';
import { CodingSplit } from '../../../src/coding/CodingSidePanel';
import { useCodingTaskLists } from '../../../src/coding/codingTaskList';
import type { Conversation, Project } from '../../../src/types';

const project = { id: 'p1', name: 'Atlas', description: 'The app', systemPrompt: 'Be brief', createdAt: '2026-12-01', updatedAt: '2026-12-01' } as Project;
const chat = (id: string, updatedAt: string, projectId = 'p1') => ({ id, title: `Chat ${id}`, updatedAt, projectId, messages: [] } as unknown as Conversation);

describe('Projects pane on wide windows', () => {
  it('lists the newest chats of the project only', () => {
    const list = latestChats([chat('a', '2026-12-01'), chat('b', '2026-12-03'), chat('c', '2026-12-02', 'other')], 'p1');
    expect(list.map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('shows a hint with nothing picked, and opens the project or a chat', () => {
    const onOpenProject = jest.fn();
    const onOpenChat = jest.fn();
    const empty = render(<ProjectPreviewPane project={null} conversations={[]} onOpenProject={onOpenProject} onOpenChat={onOpenChat} />);
    expect(empty.getByTestId('project-preview-empty')).toBeTruthy();
    const pane = render(<ProjectPreviewPane project={project} conversations={[chat('a', '2026-12-01')]} onOpenProject={onOpenProject} onOpenChat={onOpenChat} />);
    expect(pane.getByText('Be brief')).toBeTruthy();
    fireEvent.press(pane.getByTestId('project-preview-chat-a'));
    expect(onOpenChat).toHaveBeenCalledWith('a');
    fireEvent.press(pane.getByTestId('project-preview-open'));
    expect(onOpenProject).toHaveBeenCalledWith(project);
  });

  it('keeps a locked project closed', () => {
    const pane = render(<ProjectPreviewPane project={{ ...project, pinVerifier: 'x' }} conversations={[chat('a', '2026-12-01')]} onOpenProject={jest.fn()} onOpenChat={jest.fn()} />);
    expect(pane.queryByText('Be brief')).toBeNull();
    expect(pane.queryByTestId('project-preview-chat-a')).toBeNull();
  });
});

describe('Coding panel on wide windows', () => {
  it('shows the task list beside the chat, and nothing extra when off', () => {
    useCodingTaskLists.setState({ lists: { c1: { steps: [{ text: 'Write the parser', state: 'done' }, { text: 'Add tests', state: 'doing' }], updatedAt: 1 } } });
    const on = render(<CodingSplit show chatId="c1"><Text>messages</Text></CodingSplit>);
    expect(on.getByTestId('coding-panel')).toBeTruthy();
    expect(on.getByText('1 of 2 done')).toBeTruthy();
    expect(on.getByText('Add tests')).toBeTruthy();
    const off = render(<CodingSplit show={false} chatId="c1"><Text>messages</Text></CodingSplit>);
    expect(off.queryByTestId('coding-panel')).toBeNull();
    expect(off.getByText('messages')).toBeTruthy();
  });
});
