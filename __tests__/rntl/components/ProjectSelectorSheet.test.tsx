/**
 * ProjectSelectorSheet Component Tests
 *
 * Tests for the project selection bottom sheet:
 * - Visibility toggling (via AppSheet mock)
 * - Default option always present
 * - Project list rendering
 * - Checkmark indicator on active project
 * - Selection callbacks (project and default)
 * - Project type icon display
 *
 * Priority: P1 (High)
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ProjectSelectorSheet } from '../../../src/components/ProjectSelectorSheet';
import type { Project } from '../../../src/types';

jest.mock('../../../src/components/AppSheet', () => ({
  AppSheet: ({ visible, children, title }: any) => {
    if (!visible) return null;
    const { View, Text } = require('react-native');
    return (
      <View testID="app-sheet">
        <Text>{title}</Text>
        {children}
      </View>
    );
  },
}));

const mockProjects: Project[] = [
  {
    id: '1',
    name: 'Alpha',
    kind: 'writing',
    description: 'First project',
    systemPrompt: 'prompt1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: '2',
    name: 'Beta',
    kind: 'school',
    description: 'Second project',
    systemPrompt: 'prompt2',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

describe('ProjectSelectorSheet', () => {
  const defaultProps = {
    visible: true,
    onClose: jest.fn(),
    projects: mockProjects,
    activeProject: null as Project | null,
    onSelectProject: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================================
  // Visibility
  // ============================================================================
  it('renders nothing when not visible', () => {
    const { queryByTestId } = render(
      <ProjectSelectorSheet {...defaultProps} visible={false} />,
    );
    expect(queryByTestId('app-sheet')).toBeNull();
  });

  // ============================================================================
  // Default Option
  // ============================================================================
  it('renders Default option always', () => {
    const { getByText } = render(
      <ProjectSelectorSheet {...defaultProps} />,
    );
    expect(getByText('Default')).toBeTruthy();
  });

  // ============================================================================
  // Project List
  // ============================================================================
  it('renders all project names', () => {
    const { getByText } = render(
      <ProjectSelectorSheet {...defaultProps} />,
    );
    expect(getByText('Alpha')).toBeTruthy();
    expect(getByText('Beta')).toBeTruthy();
  });

  // ============================================================================
  // Checkmark Indicators
  // ============================================================================
  it('shows checkmark on active project', () => {
    const { getByTestId, queryByTestId } = render(
      <ProjectSelectorSheet
        {...defaultProps}
        activeProject={mockProjects[0]}
      />,
    );
    // The check icon should appear exactly once, on the active project
    expect(getByTestId(`project-check-${mockProjects[0].id}`)).toBeTruthy();
    expect(queryByTestId('project-check-default')).toBeNull();
  });

  it('shows checkmark on Default when no active project', () => {
    const { getByTestId } = render(
      <ProjectSelectorSheet {...defaultProps} activeProject={null} />,
    );
    expect(getByTestId('project-check-default')).toBeTruthy();
  });

  // ============================================================================
  // Selection Callbacks
  // ============================================================================
  it('calls onSelectProject(null) and onClose when Default is tapped', () => {
    const onSelectProject = jest.fn();
    const onClose = jest.fn();
    const { getByText } = render(
      <ProjectSelectorSheet
        {...defaultProps}
        onSelectProject={onSelectProject}
        onClose={onClose}
      />,
    );
    fireEvent.press(getByText('Default'));
    expect(onSelectProject).toHaveBeenCalledWith(null);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onSelectProject(project) and onClose when a project is tapped', () => {
    const onSelectProject = jest.fn();
    const onClose = jest.fn();
    const { getByText } = render(
      <ProjectSelectorSheet
        {...defaultProps}
        onSelectProject={onSelectProject}
        onClose={onClose}
      />,
    );
    fireEvent.press(getByText('Alpha'));
    expect(onSelectProject).toHaveBeenCalledWith(mockProjects[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ============================================================================
  // Project Type Icons
  // ============================================================================
  it('shows the project type icon for each project and a folder for the default', () => {
    const { getByTestId } = render(
      <ProjectSelectorSheet {...defaultProps} />,
    );
    expect(getByTestId('project-icon-default').props.name).toBe('folder');
    expect(getByTestId('project-icon-1').props.name).toBe('book');
    expect(getByTestId('project-icon-2').props.name).toBe('book-open');
  });
});
