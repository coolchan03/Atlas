/** Rendered Visual Novel materials show coverage ranges and continue with the next section of a long source. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VisualNovelScreen } from '../../../src/visualNovel/VisualNovelScreen';
import { initialVisualNovelData, useVisualNovelStore } from '../../../src/visualNovel/store';
import { lessonById } from '../../../src/visualNovel/catalog';

const lettersOf = (value: number): string => {
  let n = Math.max(1, value);
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};
const LONG = (() => {
  const sentences: string[] = [];
  while (sentences.join(' ').length < 23920) {
    sentences.push(`Record study${lettersOf(sentences.length + 1)} describes a careful classroom process for this unit.`);
  }
  sentences.push(
    'Botanists classify orchid structures by their distinctive column and pollinia arrangement.',
    'Nectar guides on petals direct visiting insects toward the reproductive center.',
    'Fragrant compounds attract nocturnal moths across long forest distances.',
    'Greenhouse trials confirm that hand pollination raises seed yield for rare orchids.',
    'Zygomorphic flowers support quasarflux pollination through specialized nectar guides.',
  );
  return sentences.join(' ');
})();

beforeEach(async () => {
  await AsyncStorage.clear();
  useVisualNovelStore.setState(initialVisualNovelData());
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

it('shows the covered range, offers Continue with next section, and reaches the last topic', async () => {
  const view = render(<VisualNovelScreen embedded />);
  fireEvent.changeText(view.getByTestId('vn-material-notes-title'), 'Long botany notes');
  fireEvent.changeText(view.getByTestId('vn-material-notes-text'), LONG);
  fireEvent.press(view.getByTestId('vn-material-add-notes'));

  await waitFor(() => expect(useVisualNovelStore.getState().materials).toHaveLength(1));
  const material = useVisualNovelStore.getState().materials[0];
  expect(material.text.length).toBeGreaterThan(24000);
  expect(view.getByTestId('vn-material-notice').props.children).toContain('Covered characters 1–');
  expect(view.getByTestId(`vn-material-coverage-${material.id}`).props.children).toMatch(/Covered characters 1–[\d,]+ of [\d,]+ \(1 of 2 sections\)\./);

  const lessonBefore = lessonById(material.lessonId, useVisualNovelStore.getState().customLessons);
  expect(lessonBefore.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(false);
  expect(view.getByTestId(`vn-material-continue-${material.id}`)).toBeTruthy();

  fireEvent.press(view.getByTestId(`vn-material-continue-${material.id}`));
  await waitFor(() => expect(view.getByTestId('vn-material-notice').props.children).toContain('Added questions from section 2 of 2'));
  expect(view.getByTestId(`vn-material-coverage-${material.id}`).props.children).toMatch(/Covered all characters 1–[\d,]+ \(2 of 2 sections\)\./);
  expect(view.queryByTestId(`vn-material-continue-${material.id}`)).toBeNull();
  const lessonAfter = lessonById(material.lessonId, useVisualNovelStore.getState().customLessons);
  expect(lessonAfter.questions.length).toBeGreaterThan(lessonBefore.questions.length);
  expect(lessonAfter.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(true);
});
