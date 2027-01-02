/**
 * Client business projects: a Business project page offers a New client project action, the form opens prefilled as a
 * client folder inside that business project, saving nests it under the business project, and the folder section lists
 * it and explains the parent-child relationship.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockNav = {
  navigate: jest.fn(), push: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
};
let mockParams: any = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

import { ProjectDetailScreen } from '../../../src/screens/ProjectDetailScreen';
import { ProjectEditScreen } from '../../../src/screens/ProjectEditScreen';
import { FolderContents } from '../../../src/screens/FolderContents';
import { useProjectStore } from '../../../src/stores/projectStore';

const stamp = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
const businessName = `Agency ${stamp}`;
let businessId = '';

beforeAll(() => {
  const business = useProjectStore.getState().createProject({
    name: businessName, description: '', systemPrompt: '', kind: 'business',
  });
  businessId = business.id;
});

beforeEach(() => {
  mockNav.navigate.mockClear();
  mockNav.push.mockClear();
  mockNav.goBack.mockClear();
  mockParams = {};
});

describe('client business projects', () => {
  it('offers New client project on the Business project page and in its folder section', () => {
    mockParams = { projectId: businessId };
    const screen = render(<ProjectDetailScreen />);
    expect(screen.getByTestId('project-new-client')).toBeTruthy();
    fireEvent.press(screen.getByTestId('project-new-client'));
    expect(mockNav.navigate).toHaveBeenCalledWith('ProjectEdit', { parentId: businessId, template: 'business-client' });

    const folderAction = screen.getByTestId('folder-new-client');
    expect(folderAction.props.accessibilityLabel).toBe('New client project inside this business');
    expect(screen.getByTestId('business-client-folder-note').props.children).toMatch(/separate sub-projects/);
    fireEvent.press(folderAction);
    expect(mockNav.navigate).toHaveBeenLastCalledWith('ProjectEdit', { parentId: businessId, template: 'business-client' });
    // The ordinary "new project inside" link is still there for non-client folders.
    expect(screen.getByTestId('folder-new-inside').props.accessibilityLabel).toBe('New project inside this project');
  });

  it('opens the form prefilled as a client workspace and saves it under the business folder', async () => {
    mockParams = { parentId: businessId, template: 'business-client' };
    const form = render(<ProjectEditScreen />);
    expect(form.getByTestId('client-project-banner')).toBeTruthy();
    expect(form.getByText(`Client folder inside ${businessName}`)).toBeTruthy();
    expect(form.getByText(/This creates a separate client project inside your business folder/)).toBeTruthy();
    expect(form.getByText('Client name *')).toBeTruthy();
    const notesField = form.getByDisplayValue(/client project folder for one client/);
    expect(notesField).toBeTruthy();

    const clientName = `Acme Client ${stamp}`;
    fireEvent.changeText(form.getByTestId('project-name-input'), clientName);
    fireEvent.press(form.getByText('Save'));

    await waitFor(() => {
      const created = useProjectStore.getState().projects.find((p) => p.name === clientName);
      expect(created).toBeTruthy();
    });
    const created = useProjectStore.getState().projects.find((p) => p.name === clientName)!;
    expect(created.parentId).toBe(businessId);
    expect(created.kind).toBe('business');
    expect(created.description).toContain(`Client project inside ${businessName}`);
    expect(created.systemPrompt).toContain(`main business project "${businessName}"`);
    expect(created.systemPrompt).toMatch(/Do not fabricate/i);
    expect(created.shareContentWithParent).toBe(true);

    // The new client project appears in the business folder contents.
    const onOpen = jest.fn();
    const onNew = jest.fn();
    const onNewClient = jest.fn();
    const folder = render(<FolderContents projectId={businessId} onOpen={onOpen} onNew={onNew} onNewClient={onNewClient} />);
    expect(folder.getByTestId(`folder-child-${created.id}`)).toBeTruthy();
    fireEvent.press(folder.getByTestId(`folder-child-${created.id}`));
    expect(onOpen).toHaveBeenCalledWith(created.id);
    fireEvent.press(folder.getByTestId('folder-new-client'));
    expect(onNewClient).toHaveBeenCalledWith(businessId);

    // On the client project's own page, a banner explains where it sits and opens the business folder.
    mockParams = { projectId: created.id };
    const detail = render(<ProjectDetailScreen />);
    const banner = detail.getByTestId('client-project-banner');
    expect(detail.getByText(`Client project inside ${businessName}`)).toBeTruthy();
    fireEvent.press(banner);
    expect(mockNav.push).toHaveBeenCalledWith('ProjectDetail', { projectId: businessId });
  });

  it('refuses to save a client project when the parent folder is not a Business project', () => {
    const general = useProjectStore.getState().createProject({
      name: `Notes ${stamp}`, description: '', systemPrompt: '', kind: 'general',
    });
    mockParams = { parentId: general.id, template: 'business-client' };
    const form = render(<ProjectEditScreen />);
    expect(form.getByTestId('client-project-parent-missing')).toBeTruthy();
    const orphanName = `Orphan Client ${stamp}`;
    fireEvent.changeText(form.getByTestId('project-name-input'), orphanName);
    fireEvent.press(form.getByText('Save'));
    expect(useProjectStore.getState().projects.some((p) => p.name === orphanName)).toBe(false);
  });
});
