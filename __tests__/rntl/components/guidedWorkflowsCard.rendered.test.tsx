/** Starter list (HOME-03 / audit H29): one divided list, labeled readiness icon, inline blocked state, details, start. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { GuidedWorkflowsCard } from '../../../src/components/GuidedWorkflowsCard';
import { GUIDED_WORKFLOWS, workflowById } from '../../../src/design/guidedWorkflows';

describe('GuidedWorkflowsCard', () => {
  const state = { tools: ['web_search', 'read_url'], hasModel: true, hasProject: false, agents: 1 };

  it('renders one divided list of starter rows with no nested cards', () => {
    const view = render(<GuidedWorkflowsCard state={state} onStart={jest.fn()} />);
    expect(view.getByTestId('guided-workflows')).toBeTruthy();
    for (const workflow of GUIDED_WORKFLOWS) {
      expect(view.getByTestId(`guided-workflows-${workflow.id}`)).toBeTruthy();
    }
    const rows = GUIDED_WORKFLOWS.map((workflow) => view.getByTestId(`guided-workflows-${workflow.id}`));
    // Every row except the last has a hairline divider; the last row has none.
    const beforeLast = StyleSheet.flatten(rows[rows.length - 2].props.style);
    const last = StyleSheet.flatten(rows[rows.length - 1].props.style);
    expect(beforeLast.borderBottomWidth).toBeGreaterThan(0);
    expect(last.borderBottomWidth).toBeUndefined();
  });

  it('shows a labeled readiness icon instead of repeated Ready text and starts a ready workflow', () => {
    const onStart = jest.fn();
    const view = render(<GuidedWorkflowsCard state={state} onStart={onStart} />);
    expect(view.queryByText('Ready to start')).toBeNull();
    expect(view.getByTestId('guided-workflows-ready-research').props.accessibilityLabel).toBe('Ready to start');
    fireEvent.press(view.getByTestId('guided-workflows-start-research'));
    expect(onStart).toHaveBeenCalledWith(workflowById('research'));
  });

  it('lists the missing prerequisite inline and disables start until it is fixed', () => {
    const onStart = jest.fn();
    const onFix = jest.fn();
    const view = render(<GuidedWorkflowsCard state={state} onStart={onStart} onFixPrerequisites={onFix} />);
    expect(view.getByTestId('guided-workflows-missing-documents')).toBeTruthy();
    expect(view.getByText('Needs: Open or create a project')).toBeTruthy();
    expect(view.queryByTestId('guided-workflows-ready-documents')).toBeNull();
    fireEvent.press(view.getByTestId('guided-workflows-start-documents'));
    expect(onStart).not.toHaveBeenCalled();
    expect(view.getByTestId('guided-workflows-start-documents').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(view.getByTestId('guided-workflows-fix-documents'));
    expect(onFix).toHaveBeenCalledTimes(1);
    expect(onFix).toHaveBeenCalledWith(workflowById('documents'));
  });

  it('opens details on request with the expanded detail and required access', () => {
    const view = render(<GuidedWorkflowsCard state={state} onStart={jest.fn()} />);
    expect(view.queryByTestId('guided-workflows-detail-research')).toBeNull();
    fireEvent.press(view.getByTestId('guided-workflows-details-research'));
    const detail = view.getByTestId('guided-workflows-detail-research');
    expect(detail).toHaveTextContent(/Browsing must be on/);
    expect(detail).toHaveTextContent(/Can use: Read/);
    expect(view.getByTestId('guided-workflows-details-research').props.accessibilityState).toMatchObject({ expanded: true });
    fireEvent.press(view.getByTestId('guided-workflows-details-research'));
    expect(view.queryByTestId('guided-workflows-detail-research')).toBeNull();
  });

  it('toggles a favorite star when the host passes favorites', () => {
    const onToggleFavorite = jest.fn();
    const view = render(
      <GuidedWorkflowsCard state={state} onStart={jest.fn()} favorites={['research']} onToggleFavorite={onToggleFavorite} />,
    );
    expect(view.getByTestId('guided-workflows-fav-research').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('guided-workflows-fav-coding').props.accessibilityState).toMatchObject({ selected: false });
    fireEvent.press(view.getByTestId('guided-workflows-fav-coding'));
    expect(onToggleFavorite).toHaveBeenCalledWith(workflowById('coding'));
  });
});
