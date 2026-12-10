/**
 * The agent testing lab shows, per model, how many graded checks passed. Runs that were never graded are counted
 * but do not move the average.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { AgentLabPanel } from '../../../src/components/AgentLabPanel';
import { useAgentStore } from '../../../src/stores/agentStore';
import type { LabRun } from '../../../src/learning/agentLab';

const run = (id: string, model: string, score: number | null): LabRun => ({
  id, at: 1, test: { question: 'q', expected: 'a' }, prompt: 'p', model, settings: 's', durationMs: 1000,
  answer: 'x', score, missing: [],
});

it('shows each model average over its graded runs and leaves ungraded runs out of the average', () => {
  const agent = { id: 'a1', name: 'Reviewer', labRuns: [run('1', 'model-b', 1), run('2', 'model-b', 0.5), run('3', 'model-b', null), run('4', 'model-a', 0)] };
  useAgentStore.setState({ agents: [agent as never] });
  const view = render(<AgentLabPanel agentId="a1" />);
  expect(view.getByTestId('lab-grades')).toBeTruthy();
  expect(view.getByTestId('lab-grade-model-b').props.accessibilityLabel).toBe('model-b: 75% over 2 graded of 3');
  expect(view.getByTestId('lab-grade-model-a').props.accessibilityLabel).toBe('model-a: 0% over 1 graded of 1');
});

it('says Not graded for a model whose runs have no score', () => {
  const agent = { id: 'a2', name: 'Writer', labRuns: [run('1', 'model-c', null)] };
  useAgentStore.setState({ agents: [agent as never] });
  const view = render(<AgentLabPanel agentId="a2" />);
  expect(view.getByTestId('lab-grade-model-c').props.accessibilityLabel).toBe('model-c: Not graded');
});
