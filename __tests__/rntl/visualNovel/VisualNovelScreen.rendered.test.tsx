/** S3-01 rendered: first-run guide choice, branching scene, wrong-answer feedback, resume, summary and accessibility. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VisualNovelScreen } from '../../../src/visualNovel/VisualNovelScreen';
import { initialVisualNovelData, useVisualNovelStore } from '../../../src/visualNovel/store';
import { LESSONS, lessonById } from '../../../src/visualNovel/catalog';

const findQuestion = () => {
  const session = useVisualNovelStore.getState().activeSession!;
  const lesson = lessonById(session.lessonId);
  return lesson.questions.find((q) => q.id === session.questionIds[session.index])!;
};

beforeEach(async () => {
  await AsyncStorage.clear();
  useVisualNovelStore.setState(initialVisualNovelData());
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('VisualNovelScreen first-run setup', () => {
  it('offers four adult guides, keeps Start off until one is picked, and shows lesson source and offline notes', () => {
    const view = render(<VisualNovelScreen embedded />);
    expect(view.getByTestId('vn-setup')).toBeTruthy();
    expect(view.queryByText('Story lessons')).toBeNull();
    expect(view.getByTestId('vn-character-jake')).toBeTruthy();
    expect(view.getByTestId('vn-character-maya')).toBeTruthy();
    expect(view.getByTestId('vn-character-prof-owl')).toBeTruthy();
    expect(view.getByTestId('vn-character-shelly')).toBeTruthy();
    expect(view.getByTestId('vn-character-jake').props.accessibilityLabel).toContain('Choose Jake');
    expect(view.getByTestId('vn-pick-guide-note').props.children).toContain('all adults');
    expect(view.getByTestId('vn-start').props.accessibilityState.disabled).toBe(true);

    fireEvent.press(view.getByTestId('vn-character-maya'));
    expect(useVisualNovelStore.getState().characterId).toBe('maya');
    expect(view.getByTestId('vn-character-maya').props.accessibilityState.selected).toBe(true);
    expect(view.getByTestId('vn-character-blurb').props.children).toContain('original adult tutor');
    expect(view.getByTestId('vn-start').props.accessibilityState.disabled).toBe(false);

    expect(view.getByTestId('vn-source-note')).toBeTruthy();
    expect(view.getByText(/Original lesson written for Atlas/)).toBeTruthy();
    expect(view.getByTestId('vn-model-note').props.children).toBeTruthy();
    expect(view.getByText(/works offline with no model or download/i)).toBeTruthy();
    expect(view.getByTestId('vn-tutor-note')).toBeTruthy();
    expect(view.getByTestId('vn-progress-none')).toBeTruthy();

    fireEvent.press(view.getByTestId('vn-subject-biology'));
    expect(useVisualNovelStore.getState().lessonId).toBe('biology-cells');
    expect(view.getByTestId('vn-lesson-biology-cells').props.accessibilityState.selected).toBe(true);
    fireEvent.press(view.getByTestId('vn-difficulty-easy'));
    expect(useVisualNovelStore.getState().difficulty).toBe('easy');
    expect(view.getByTestId('vn-difficulty-note').props.children).toContain('Hints show');
    fireEvent.press(view.getByTestId('vn-length-3'));
    expect(useVisualNovelStore.getState().length).toBe(3);
    expect(view.getByTestId('vn-romance-toggle').props.accessibilityState.selected).toBeFalsy();
    fireEvent.press(view.getByTestId('vn-romance-toggle'));
    expect(view.getByTestId('vn-romance-toggle').props.accessibilityState.selected).toBe(true);
    expect(view.getByText('Romance tone: On')).toBeTruthy();
  });

  it('shows the standalone header, hides it when embedded, and keeps 48dp touch targets', () => {
    const standalone = render(<VisualNovelScreen />);
    expect(standalone.getByText('Story lessons')).toBeTruthy();
    standalone.unmount();
    const view = render(<VisualNovelScreen embedded />);
    expect(view.queryByText('Story lessons')).toBeNull();
    const guideCard = view.getByTestId('vn-character-jake');
    expect(guideCard.props.accessibilityRole).toBe('button');
    expect(StyleSheet.flatten(guideCard.props.style).minHeight).toBeGreaterThanOrEqual(48);
    const start = view.getByTestId('vn-start');
    expect(StyleSheet.flatten(start.props.style).minHeight).toBeGreaterThanOrEqual(48);
  });
});

describe('VisualNovelScreen lesson flow', () => {
  it('runs a scene branch, shows a wrong-answer explanation and review, then completes and saves progress', () => {
    const view = render(<VisualNovelScreen embedded />);
    fireEvent.press(view.getByTestId('vn-character-jake'));
    fireEvent.press(view.getByTestId('vn-difficulty-standard'));
    fireEvent.press(view.getByTestId('vn-length-3'));
    fireEvent.press(view.getByTestId('vn-start'));

    expect(view.getByTestId('vn-play')).toBeTruthy();
    expect(view.getByTestId('vn-progress-label').props.children).toBe('Scene · One-step equations');
    expect(view.getByTestId('vn-scene-title').props.children).toBe('Library');
    expect(view.getByTestId('vn-character-name').props.children).toBe('Jake');
    expect(view.getByTestId('vn-scene-heading').props.children).toBe('How do you want to start?');
    expect(view.getByTestId('vn-choice-note').props.children).toContain('never changes whether an answer is right');
    expect(view.getByTestId('vn-choice-guided').props.accessibilityRole).toBe('button');
    expect(StyleSheet.flatten(view.getByTestId('vn-choice-guided').props.style).minHeight).toBeGreaterThanOrEqual(48);

    fireEvent.press(view.getByTestId('vn-choice-guided'));
    expect(useVisualNovelStore.getState().activeSession?.effectiveDifficulty).toBe('easy');
    expect(view.getByTestId('vn-progress-label').props.children).toBe('Question 1 of 3 · Easy');
    expect(view.getByTestId('vn-scene-title').props.children).toContain('quiet study table');
    expect(view.getByTestId('vn-hint').props.children).toContain('Hint:');

    const first = findQuestion();
    const wrong = (first.answer + 1) % first.choices.length;
    expect(view.getByTestId('vn-question').props.children).toBe(first.prompt);
    expect(view.getByTestId('vn-answer-0').props.accessibilityLabel).toBe(`Answer 1: ${first.choices[0]}`);
    fireEvent.press(view.getByTestId(`vn-answer-${wrong}`));

    expect(view.getByTestId('vn-feedback-title').props.children).toBe('Not quite');
    expect(view.getByTestId('vn-feedback-explanation').props.children).toBe(first.explanation);
    expect(view.getByTestId('vn-review-note').props.children).toContain(first.concept);
    expect(view.getByTestId('vn-choice-unaffected').props.children).toContain('Your answer decided right or wrong');
    expect(view.getByTestId('vn-feedback-source').props.children).toContain('Source:');
    expect(view.getByTestId('vn-answer-0').props.accessibilityState.disabled).toBe(true);
    expect(view.getByText('Next question')).toBeTruthy();

    fireEvent.press(view.getByTestId('vn-next'));
    expect(view.getByTestId('vn-progress-label').props.children).toBe('Question 2 of 3 · Easy');
    const second = findQuestion();
    fireEvent.press(view.getByTestId(`vn-answer-${second.answer}`));
    expect(view.getByTestId('vn-feedback-title').props.children).toBe('Correct');
    expect(view.getByTestId('vn-mastery-earned').props.children).toContain('mastery earned');
    fireEvent.press(view.getByTestId('vn-next'));

    const third = findQuestion();
    fireEvent.press(view.getByTestId(`vn-answer-${third.answer}`));
    expect(view.getByText('See results')).toBeTruthy();
    fireEvent.press(view.getByTestId('vn-next'));

    expect(view.getByTestId('vn-summary')).toBeTruthy();
    expect(view.getByTestId('vn-summary-score').props.children).toBe('You answered 2 of 3 correctly.');
    expect(view.getByTestId('vn-summary-mastery').props.children).toContain('Working difficulty: easy');
    expect(view.getByTestId('vn-summary-mastery').props.children).toContain('Work through an example first');
    expect(view.getByTestId('vn-summary-retry-note').props.children).toContain('1 idea is not mastered yet');
    expect(view.getByTestId('vn-summary-review-0')).toBeTruthy();
    expect(view.getByTestId('vn-summary-review-2')).toBeTruthy();
    expect(view.getByTestId('vn-summary-source').props.children).toContain('No model was needed');
    expect(useVisualNovelStore.getState().progress['mathematics:jake']).toMatchObject({ total: 3, correct: 2 });

    fireEvent.press(view.getByTestId('vn-home'));
    expect(view.getByTestId('vn-setup')).toBeTruthy();
    expect(view.getByTestId('vn-progress-current').props.children).toContain('Mathematics with Jake: 2 of 3 correct');
    expect(view.getByTestId('vn-progress-mathematics-jake')).toBeTruthy();
  });

  it('resumes directly after a crash and after Save and exit', () => {
    const view = render(<VisualNovelScreen embedded />);
    fireEvent.press(view.getByTestId('vn-character-shelly'));
    fireEvent.press(view.getByTestId('vn-length-3'));
    fireEvent.press(view.getByTestId('vn-start'));
    fireEvent.press(view.getByTestId('vn-choice-solo'));
    const first = findQuestion();
    fireEvent.press(view.getByTestId(`vn-answer-${first.answer}`));
    expect(view.getByTestId('vn-feedback')).toBeTruthy();
    // Crash: unmount without Save and exit.
    view.unmount();

    const again = render(<VisualNovelScreen embedded />);
    expect(again.getByTestId('vn-play')).toBeTruthy();
    expect(again.getByTestId('vn-feedback-title').props.children).toBe('Correct');
    expect(again.getByTestId('vn-progress-label').props.children).toBe('Question 1 of 3 · Standard');
    fireEvent.press(again.getByTestId('vn-next'));
    expect(again.getByTestId('vn-progress-label').props.children).toBe('Question 2 of 3 · Standard');
    fireEvent.press(again.getByTestId('vn-save-exit'));

    expect(again.getByTestId('vn-setup')).toBeTruthy();
    expect(again.getByTestId('vn-resume-card')).toBeTruthy();
    expect(again.getByText(/Your place is saved/)).toBeTruthy();
    again.unmount();

    const third = render(<VisualNovelScreen embedded />);
    expect(third.getByTestId('vn-resume-card')).toBeTruthy();
    expect(third.getByTestId('vn-progress-current').props.children).toContain('Mathematics with Shelly: 1 of 1 correct');
    fireEvent.press(third.getByTestId('vn-resume'));
    expect(third.getByTestId('vn-play')).toBeTruthy();
    expect(third.getByTestId('vn-progress-label').props.children).toBe('Question 2 of 3 · Standard');
    expect(third.getByTestId('vn-save-exit')).toBeTruthy();
  });

  it('skips the story and shows only the optional light line when romance tone is on', () => {
    const view = render(<VisualNovelScreen embedded />);
    fireEvent.press(view.getByTestId('vn-character-maya'));
    fireEvent.press(view.getByTestId('vn-romance-toggle'));
    fireEvent.press(view.getByTestId('vn-skip-story-toggle'));
    expect(useVisualNovelStore.getState().skipStory).toBe(true);
    fireEvent.press(view.getByTestId('vn-start'));
    expect(view.getByTestId('vn-story-skipped')).toBeTruthy();
    expect(view.queryByTestId('vn-scene-heading')).toBeNull();
    expect(view.getByTestId('vn-question')).toBeTruthy();
    expect(view.getByTestId('vn-dialogue-0').props.children).toBe('Story skipped. The questions begin now.');
    fireEvent.press(view.getByTestId('vn-save-exit'));
    fireEvent.press(view.getByTestId('vn-discard-paused'));
    // Romance is still on in setup; start a story session and check the optional light line is present.
    fireEvent.press(view.getByTestId('vn-skip-story-toggle'));
    fireEvent.press(view.getByTestId('vn-start'));
    expect(view.getByTestId('vn-romance-on')).toBeTruthy();
    expect(view.getAllByText(/I like studying with you/).length).toBeGreaterThan(0);
    expect(LESSONS.length).toBe(3);
  });
});
