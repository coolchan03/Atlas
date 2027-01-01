/** Reading a finding's source evidence: clear toggle, live loading, safe dates and real citations. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockGetFinding = jest.fn();
jest.mock('../../../src/knowledge/cycles', () => ({
  getFinding: (...args: unknown[]) => mockGetFinding(...args),
}));

import { FindingEvidencePanel } from '../../../src/screens/learningReliability/FindingEvidencePanel';

beforeEach(() => mockGetFinding.mockReset());

it('loads the finding with its saved evidence, safe date and 48 dp toggle', async () => {
  mockGetFinding.mockResolvedValueOnce({
    finding: 'Boil water for one minute at high altitude.',
    status: 'accepted',
    updatedAt: undefined,
    evidence: [{ sourceHash: 'h1', chunkId: 'c1', sourceId: 's1', locator: 'Page 4', quote: 'Rolling boil for one minute.' }],
  });
  const view = render(<FindingEvidencePanel id="finding-1" />);
  const toggle = view.getByTestId('finding-evidence-toggle');
  expect(StyleSheet.flatten(toggle.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(toggle.props.accessibilityLabel).toBe('Read source evidence');
  expect(toggle.props.accessibilityState.expanded).toBe(false);

  fireEvent.press(toggle);
  expect(view.getByTestId('finding-evidence-toggle').props.accessibilityLabel).toBe('Hide source evidence');
  expect(view.getByText('Reading evidence...').props.accessibilityLiveRegion).toBe('polite');
  await waitFor(() => expect(view.getByText('Boil water for one minute at high altitude.')).toBeTruthy());
  expect(view.getByText('Stored status: accepted. Updated: unknown date')).toBeTruthy();
  expect(view.getByText('Rolling boil for one minute.')).toBeTruthy();
});
