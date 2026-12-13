import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { useLongRuns } from '../../../src/longrun/store';
import { resetOvernightForTests, useOvernight, type OvernightActions } from '../../../src/overnight/overnight';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useProjectStore } from '../../../src/stores/projectStore';

/**
 * The model calls are the device boundary, so they are faked here. The plan builder, the steps and the stop button are the real ones.
 */
const pausedJob = { id: 'job-1', status: 'paused', instruction: 'Summarise the court cases', units: [], results: {} };

beforeEach(() => {
  resetOvernightForTests();
  useLongRuns.setState({ jobs: [] });
});

const fakes = (): OvernightActions => ({
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 0),
  miniapp: jest.fn(async () => 'The page passed the checks.'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
});

test('a plan runs the briefing and shows it as done, then says the run is finished', async () => {
  const actions = fakes();
  const { getByTestId, getByText } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.press(getByTestId('overnight-start'));

  await waitFor(() => expect(getByTestId('overnight-status').props.children).toMatch(/Finished/));
  expect(actions.briefing).toHaveBeenCalledTimes(1);
  expect(getByText("Today's briefing: Done")).toBeTruthy();
  expect(getByText('Briefing ready.')).toBeTruthy();
});

test('stop ends the run after the step in progress: the next step is skipped and what finished is kept', async () => {
  useLongRuns.setState({ jobs: [pausedJob as never] });
  let finishBriefing!: () => void;
  const actions = fakes();
  actions.briefing = jest.fn(() => new Promise<void>((resolve) => { finishBriefing = resolve; }));
  actions.stopStep = jest.fn(() => finishBriefing());
  const { getByTestId, getByText, queryByTestId } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.press(getByTestId('overnight-add-longrun-job-1'));
  fireEvent.press(getByTestId('overnight-start'));
  await waitFor(() => expect(queryByTestId('overnight-stop')).toBeTruthy());

  fireEvent.press(getByTestId('overnight-stop'));
  expect(actions.stopStep).toHaveBeenCalledTimes(1);
  await act(async () => { await Promise.resolve(); });

  await waitFor(() => expect(getByTestId('overnight-status').props.children).toMatch(/Stopped/));
  expect(actions.longRun).not.toHaveBeenCalled();
  expect(getByText('Long run: Skipped')).toBeTruthy();
});

test('a run cut off when the app closed comes back stopped, and Resume runs the step that did not finish', async () => {
  const saved = {
    state: {
      status: 'running',
      plan: [{ id: 'briefing', kind: 'briefing', label: "Today's briefing" }],
      steps: [{ id: 'briefing', label: "Today's briefing", state: 'running', detail: '' }],
    },
    version: 1,
  };
  await AsyncStorage.setItem('atlas-overnight-plan', JSON.stringify(saved));
  await useOvernight.persist.rehydrate();
  const actions = fakes();
  const { getByTestId, getByText } = render(<OvernightCard actions={actions} />);

  expect(getByTestId('overnight-status').props.children).toMatch(/Stopped/);
  expect(getByText('The app closed during this step.')).toBeTruthy();

  fireEvent.press(getByTestId('overnight-resume'));

  await waitFor(() => expect(getByTestId('overnight-status').props.children).toMatch(/Finished/));
  expect(actions.briefing).toHaveBeenCalledTimes(1);
  expect(getByText("Today's briefing: Done")).toBeTruthy();
});

test('a plan can summarise a project and ends with a digest of what finished', async () => {
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Court cases' } as never] });
  const actions = fakes();
  const { getByTestId, getByText } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.press(getByTestId('overnight-add-summaries-p1'));
  fireEvent.press(getByTestId('overnight-start'));

  await waitFor(() => expect(getByTestId('overnight-digest').props.children).toBe('Last run: 2 finished, 0 failed, 0 not reached.'));
  expect(actions.summaries).toHaveBeenCalledTimes(1);
  expect(getByText('Document summaries: Done')).toBeTruthy();
});
