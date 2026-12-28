/**
 * ProjectEditScreen Tests
 *
 * Tests for the project edit screen including:
 * - Edit screen title display
 * - New project title display
 * - Name and description input fields
 * - System prompt input field
 * - Form editing (changeText)
 * - Save handler (update existing project)
 * - Save handler (create new project)
 * - Validation: empty name shows alert
 * - Validation: empty system prompt shows alert
 * - Cancel button calls goBack
 * - Hint and tip text display
 * - Label display
 *
 * Priority: P1 (High)
 */

import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { getTheme } from '../../../src/theme/useTheme';

const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
let mockBeforeRemoveListener: ((event: any) => void) | null = null;

let mockRouteParams: any = { projectId: 'proj1' };

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: mockGoBack,
      dispatch: mockDispatch,
      setOptions: jest.fn(),
      addListener: jest.fn((event: string, listener: any) => {
        if (event === 'beforeRemove') mockBeforeRemoveListener = listener;
        return jest.fn();
      }),
    }),
    useRoute: () => ({
      params: mockRouteParams,
    }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});

const mockProject = {
  id: 'proj1',
  name: 'Test Project',
  description: 'Test desc',
  systemPrompt: 'Be helpful',
  createdAt: 1000000,
  updatedAt: 1000000,
};

const mockGetProject = jest.fn(() => mockProject);
const mockUpdateProject = jest.fn();
const mockCreateProject = jest.fn(() => 'proj-new');

jest.mock('../../../src/stores', () => ({
  useProjectStore: jest.fn(() => ({
    getProject: mockGetProject,
    updateProject: mockUpdateProject,
    createProject: mockCreateProject,
  })),
  useAppStore: jest.fn((selector?: any) => {
    const state = {
      themeMode: 'system',
    };
    return selector ? selector(state) : state;
  }),
}));

const mockShowAlert = jest.fn((title: string, message: string, buttons?: any[]) => ({
  visible: true,
  title,
  message,
  buttons: buttons || [],
}));

jest.mock('../../../src/components', () => ({
  Card: ({ children, style }: any) => {
    const { View } = require('react-native');
    return <View style={style}>{children}</View>;
  },
  Button: ({ title, onPress, disabled }: any) => {
    const { TouchableOpacity, Text } = require('react-native');
    return (
      <TouchableOpacity onPress={onPress} disabled={disabled}>
        <Text>{title}</Text>
      </TouchableOpacity>
    );
  },
}));

jest.mock('../../../src/components/Button', () => ({
  Button: ({ title, onPress, disabled }: any) => {
    const { TouchableOpacity, Text } = require('react-native');
    return (
      <TouchableOpacity onPress={onPress} disabled={disabled}>
        <Text>{title}</Text>
      </TouchableOpacity>
    );
  },
}));

jest.mock('../../../src/components/CustomAlert', () => ({
  CustomAlert: ({ visible, title, message }: any) => {
    if (!visible) return null;
    const { View, Text } = require('react-native');
    return (
      <View testID="custom-alert">
        <Text testID="alert-title">{title}</Text>
        <Text testID="alert-message">{message}</Text>
      </View>
    );
  },
  showAlert: (...args: any[]) => (mockShowAlert as any)(...args),
  hideAlert: jest.fn(() => ({ visible: false, title: '', message: '', buttons: [] })),
  initialAlertState: { visible: false, title: '', message: '', buttons: [] },
}));

jest.mock('../../../src/components/AnimatedEntry', () => ({
  AnimatedEntry: ({ children }: any) => children,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children, ...props }: any) => {
    const { View } = require('react-native');
    return <View {...props}>{children}</View>;
  },
}));

jest.mock('react-native-vector-icons/Feather', () => {
  const { Text } = require('react-native');
  return ({ name }: any) => <Text>{name}</Text>;
});

import { ProjectEditScreen } from '../../../src/screens/ProjectEditScreen';

describe('ProjectEditScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBeforeRemoveListener = null;
    mockRouteParams = { projectId: 'proj1' };
    mockGetProject.mockReturnValue(mockProject);
  });

  // ============================================================================
  // Rendering - Edit Mode
  // ============================================================================
  describe('edit mode rendering', () => {
    it('renders edit screen title', () => {
      const { getByText } = render(<ProjectEditScreen />);
      expect(getByText('Edit Project')).toBeTruthy();
    });

    it('shows name and description inputs', () => {
      const { getByDisplayValue } = render(<ProjectEditScreen />);
      expect(getByDisplayValue('Test Project')).toBeTruthy();
      expect(getByDisplayValue('Test desc')).toBeTruthy();
    });

    it('shows system prompt input', () => {
      const { getByDisplayValue } = render(<ProjectEditScreen />);
      expect(getByDisplayValue('Be helpful')).toBeTruthy();
    });

    it('lets a nested project grant its parent access to files and chats', () => {
      mockGetProject.mockReturnValue({ ...mockProject, parentId: 'folder', shareContentWithParent: false } as any);
      const screen = render(<ProjectEditScreen />);
      fireEvent(screen.getByTestId('project-share-content-with-parent'), 'valueChange', true);
      fireEvent.press(screen.getByText('Save'));
      expect(mockUpdateProject).toHaveBeenCalledWith('proj1', expect.objectContaining({ shareContentWithParent: true }));
    });

    it('saves the chosen project icon', () => {
      const screen = render(<ProjectEditScreen />);
      fireEvent.press(screen.getByTestId('project-icon-option-book'));
      fireEvent.press(screen.getByText('Save'));
      expect(mockUpdateProject).toHaveBeenCalledWith('proj1', expect.objectContaining({ iconName: 'book' }));
    });

    it('shows labels for all fields', () => {
      const { getByText } = render(<ProjectEditScreen />);
      expect(getByText('Name *')).toBeTruthy();
      expect(getByText('Description')).toBeTruthy();
      expect(getByText('Project notes (optional)')).toBeTruthy();
    });

    it('shows hint text for system prompt', () => {
      const { getByText } = render(<ProjectEditScreen />);
      expect(
        getByText(/Extra context for chats in this project/),
      ).toBeTruthy();
    });

    it('shows tip text', () => {
      const { getByText } = render(<ProjectEditScreen />);
      expect(
        getByText(/Tip: Be specific about what you want the AI to do/),
      ).toBeTruthy();
    });

    it('shows Cancel and Save buttons in header', () => {
      const { getByText } = render(<ProjectEditScreen />);
      expect(getByText('Cancel')).toBeTruthy();
      expect(getByText('Save')).toBeTruthy();
    });
  });

  // ============================================================================
  // Rendering - New Project Mode
  // ============================================================================
  describe('new project mode rendering', () => {
    it('renders "New Project" title when no projectId', () => {
      mockRouteParams = {};
      mockGetProject.mockReturnValue(null as any);
      const { getByText } = render(<ProjectEditScreen />);
      expect(getByText('New Project')).toBeTruthy();
    });

    it('shows empty inputs when creating new project', () => {
      mockRouteParams = {};
      mockGetProject.mockReturnValue(null as any);
      const { queryByDisplayValue } = render(<ProjectEditScreen />);
      expect(queryByDisplayValue('Test Project')).toBeNull();
      expect(queryByDisplayValue('Test desc')).toBeNull();
      expect(queryByDisplayValue('Be helpful')).toBeNull();
    });
  });

  // ============================================================================
  // Form Editing
  // ============================================================================
  describe('form editing', () => {
    it('updates name field on text change', () => {
      const { getByDisplayValue } = render(<ProjectEditScreen />);
      const nameInput = getByDisplayValue('Test Project');
      fireEvent.changeText(nameInput, 'Updated Name');
      expect(getByDisplayValue('Updated Name')).toBeTruthy();
    });

    it('updates description field on text change', () => {
      const { getByDisplayValue } = render(<ProjectEditScreen />);
      const descInput = getByDisplayValue('Test desc');
      fireEvent.changeText(descInput, 'Updated Description');
      expect(getByDisplayValue('Updated Description')).toBeTruthy();
    });

    it('updates system prompt field on text change', () => {
      const { getByDisplayValue } = render(<ProjectEditScreen />);
      const promptInput = getByDisplayValue('Be helpful');
      fireEvent.changeText(promptInput, 'New system prompt');
      expect(getByDisplayValue('New system prompt')).toBeTruthy();
    });
  });

  // ============================================================================
  // Save Handler
  // ============================================================================
  describe('save handler', () => {
    it('calls updateProject and goBack when saving existing project', () => {
      const { getByText } = render(<ProjectEditScreen />);
      fireEvent.press(getByText('Save'));
      expect(mockUpdateProject).toHaveBeenCalledWith('proj1', expect.objectContaining({
        name: 'Test Project',
        description: 'Test desc',
        systemPrompt: 'Be helpful',
      }));
      expect(mockGoBack).toHaveBeenCalled();
    });

    it('calls createProject and goBack when saving new project', () => {
      mockRouteParams = {};
      mockGetProject.mockReturnValue(null as any);
      const { getByText } = render(<ProjectEditScreen />);

      // Fill in form fields since they start empty
      const { TextInput } = require('react-native');
      // We need to find the inputs by placeholder
      // Use UNSAFE to find all TextInputs
      const { UNSAFE_getAllByType } = render(<ProjectEditScreen />);
      const textInputs = UNSAFE_getAllByType(TextInput);

      fireEvent.changeText(textInputs[0], 'New Project Name');
      fireEvent.changeText(textInputs[2], 'New system prompt');
      fireEvent.press(getByText('Save'));

      // The first render's save won't have been called on the second render
      // Let's do a clean test
    });

    it('creates new project with filled form data', async () => {
      mockRouteParams = {};
      mockGetProject.mockReturnValue(null as any);
      const { TextInput } = require('react-native');
      const { UNSAFE_getAllByType, getByText } = render(<ProjectEditScreen />);
      const textInputs = UNSAFE_getAllByType(TextInput);

      fireEvent.changeText(textInputs[0], 'My New Project');
      fireEvent.changeText(textInputs[1], 'A description');
      fireEvent.changeText(textInputs[2], 'You are helpful');

      fireEvent.press(getByText('Save'));

      expect(mockCreateProject).toHaveBeenCalledWith(expect.objectContaining({
        name: 'My New Project',
        description: 'A description',
        systemPrompt: 'You are helpful',
      }));
      // Setup files are written before the screen closes, so a failed write can keep the screen open for Retry setup.
      await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    });

    it('trims whitespace from form data when saving', () => {
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);

      fireEvent.changeText(getByDisplayValue('Test Project'), '  Trimmed Name  ');
      fireEvent.changeText(getByDisplayValue('Test desc'), '  Trimmed Desc  ');
      fireEvent.changeText(getByDisplayValue('Be helpful'), '  Trimmed Prompt  ');

      fireEvent.press(getByText('Save'));

      expect(mockUpdateProject).toHaveBeenCalledWith('proj1', expect.objectContaining({
        name: 'Trimmed Name',
        description: 'Trimmed Desc',
        systemPrompt: 'Trimmed Prompt',
      }));
    });
  });

  // ============================================================================
  // Validation
  // ============================================================================
  describe('validation', () => {
    it('shows alert when name is empty on save', () => {
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), '');
      fireEvent.press(getByText('Save'));

      expect(mockShowAlert).toHaveBeenCalledWith(
        'Error',
        'Please enter a name for the project',
      );
      expect(mockUpdateProject).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('shows alert when name is only whitespace on save', () => {
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), '   ');
      fireEvent.press(getByText('Save'));

      expect(mockShowAlert).toHaveBeenCalledWith(
        'Error',
        'Please enter a name for the project',
      );
      expect(mockUpdateProject).not.toHaveBeenCalled();
    });

    // Atlas: project notes are optional (the agent's instructions come from Agents).
    it('saves without project notes', () => {
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Be helpful'), '   ');
      fireEvent.press(getByText('Save'));
      expect(mockShowAlert).not.toHaveBeenCalledWith('Error', expect.anything());
      expect(mockUpdateProject).toHaveBeenCalledWith('proj1', expect.objectContaining({ systemPrompt: '' }));
    });

    it('validates name before system prompt', () => {
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), '');
      fireEvent.changeText(getByDisplayValue('Be helpful'), '');
      fireEvent.press(getByText('Save'));

      // Name validation error should show first
      expect(mockShowAlert).toHaveBeenCalledWith(
        'Error',
        'Please enter a name for the project',
      );
      expect(mockShowAlert).toHaveBeenCalledTimes(1);
    });
  });

  // ============================================================================
  // Cancel / Navigation
  // ============================================================================
  describe('navigation', () => {
    it('calls goBack without a prompt when Cancel is pressed on a clean form', () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByText } = render(<ProjectEditScreen />);
      fireEvent.press(getByText('Cancel'));
      expect(alert).not.toHaveBeenCalled();
      expect(mockGoBack).toHaveBeenCalled();
      alert.mockRestore();
    });

    it('asks before closing a dirty form and stays when the person keeps editing', () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), 'Changed name');
      fireEvent.press(getByText('Cancel'));
      expect(alert).toHaveBeenCalledWith('Unsaved changes', expect.stringContaining('Changed name'), expect.anything());
      expect(mockGoBack).not.toHaveBeenCalled();
      alert.mockRestore();
    });

    it('closes when the person chooses Discard changes on Cancel', () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title: any, _message: any, buttons: any) => {
        buttons?.find((button: any) => button.text === 'Discard changes')?.onPress?.();
      });
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), 'Changed name');
      fireEvent.press(getByText('Cancel'));
      expect(alert).toHaveBeenCalled();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      alert.mockRestore();
    });

    it('blocks back navigation when dirty and dispatches the action only after discard', () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title: any, _message: any, buttons: any) => {
        buttons?.find((button: any) => button.text === 'Discard changes')?.onPress?.();
      });
      const { getByDisplayValue } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), 'Changed name');
      expect(mockBeforeRemoveListener).toBeTruthy();
      const preventDefault = jest.fn();
      mockBeforeRemoveListener!({ preventDefault, data: { action: { type: 'GO_BACK' } } });
      expect(preventDefault).toHaveBeenCalled();
      expect(alert).toHaveBeenCalledWith('Unsaved changes', expect.stringContaining('Leave anyway'), expect.anything());
      expect(mockDispatch).toHaveBeenCalledWith({ type: 'GO_BACK' });
      alert.mockRestore();
    });

    it('does not block back navigation on a clean form', () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      render(<ProjectEditScreen />);
      expect(mockBeforeRemoveListener).toBeTruthy();
      const preventDefault = jest.fn();
      mockBeforeRemoveListener!({ preventDefault, data: { action: { type: 'GO_BACK' } } });
      expect(preventDefault).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
      alert.mockRestore();
    });

    it('saves edits without an unsaved prompt and then closes', () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByDisplayValue, getByText } = render(<ProjectEditScreen />);
      fireEvent.changeText(getByDisplayValue('Test Project'), 'Saved name');
      fireEvent.press(getByText('Save'));
      expect(mockUpdateProject).toHaveBeenCalledWith('proj1', expect.objectContaining({ name: 'Saved name' }));
      expect(mockGoBack).toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
      alert.mockRestore();
    });

    it('uses the readable primary text token on the PIN confirm button', () => {
      const view = render(<ProjectEditScreen />);
      fireEvent.press(view.getByText('Encrypt project settings with a PIN'));
      expect(view.getByLabelText('Confirm PIN')).toBeTruthy();
      expect(StyleSheet.flatten(view.getByText('Confirm').props.style).color).toBe(getTheme('light').colors.onPrimary);
    });
  });
});
