/** Guided workflows: a ready workflow starts, an unready one lists what is missing (audit H29). */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { GuidedWorkflowsCard } from '../../../src/components/GuidedWorkflowsCard';
import { workflowById } from '../../../src/design/guidedWorkflows';

describe('GuidedWorkflowsCard', () => {
  const state = { tools: ['web_search', 'read_url'], hasModel: true, hasProject: false, agents: 1 };

  it('starts a ready workflow with one tap', () => {
    const onStart = jest.fn();
    const { getByTestId, getAllByText } = render(<GuidedWorkflowsCard state={state} onStart={onStart} />);
    expect(getAllByText('Ready to start').length).toBeGreaterThan(0);
    fireEvent.press(getByTestId('guided-workflows-start-research'));
    expect(onStart).toHaveBeenCalledWith(workflowById('research'));
  });

  it('lists missing prerequisites and disables the start button', () => {
    const onStart = jest.fn();
    const onFix = jest.fn();
    const { getByTestId, getByText } = render(<GuidedWorkflowsCard state={state} onStart={onStart} onFixPrerequisites={onFix} />);
    expect(getByTestId('guided-workflows-missing-documents')).toBeTruthy();
    expect(getByText('- Open or create a project')).toBeTruthy();
    fireEvent.press(getByTestId('guided-workflows-start-documents'));
    expect(onStart).not.toHaveBeenCalled();
    expect(getByTestId('guided-workflows-start-documents').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(getByTestId('guided-workflows-fix-documents'));
    expect(onFix).toHaveBeenCalledTimes(1);
  });
});
