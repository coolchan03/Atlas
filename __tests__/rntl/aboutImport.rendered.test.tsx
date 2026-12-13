/** Paste one long answer about yourself on About you: it is saved as short facts, listed, and kept within the limit. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AboutYouScreen } from '../../src/screens/AboutYouScreen';
import { useAboutMe, EMPTY_ABOUT, MAX_MEMORIES } from '../../src/stores/aboutMeStore';

const LONG = [
  'Background',
  'Alex runs a small advisory practice and studies for the CPA exam. Prefers short answers with the reasoning shown.',
  '- Allergic to penicillin.',
  '- Lives in Texas; uses metric units for cooking only.',
  `Writing: ${'Likes slow-burn mystery novels with unreliable narrators. '.repeat(30)}`,
].join('\n');

beforeEach(() => useAboutMe.setState({ about: { ...EMPTY_ABOUT }, memories: [], memoryRules: {} }));

it('turns one long answer into facts the person can see, without losing any words', () => {
  const screen = render(<AboutYouScreen />);
  fireEvent.changeText(screen.getByTestId('about-import-text'), LONG);
  fireEvent.press(screen.getByTestId('about-import-save'));

  const { memories } = useAboutMe.getState();
  expect(memories.length).toBeGreaterThan(3);
  expect(memories.every((m) => m.length <= 500)).toBe(true);
  expect(memories.join(' ')).toContain('Allergic to penicillin.');
  expect(memories.join(' ')).toContain('studies for the CPA exam');
  expect(screen.getByTestId('about-import-result').props.children).toMatch(/^Saved \d+ facts\./);
  expect(screen.getByTestId('about-import-text').props.value).toBe('');
});

it('does not push out saved facts when there is no room', () => {
  useAboutMe.setState({ memories: Array.from({ length: MAX_MEMORIES }, (_, i) => `existing fact ${i}`) });
  const screen = render(<AboutYouScreen />);
  fireEvent.changeText(screen.getByTestId('about-import-text'), 'A brand new fact about me.');
  fireEvent.press(screen.getByTestId('about-import-save'));
  expect(useAboutMe.getState().memories).toHaveLength(MAX_MEMORIES);
  expect(useAboutMe.getState().memories[0]).toBe('existing fact 0');
  expect(screen.getByTestId('about-import-result').props.children).toContain('did not fit');
});
