/** Rendered Visual Novel AI scenes: setup toggle, on-demand generation, loading, error/retry and built-in fallback. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VisualNovelScreen } from '../../../src/visualNovel/VisualNovelScreen';
import { generateGroundedScene } from '../../../src/visualNovel/aiScene';
import { initialVisualNovelData, useVisualNovelStore } from '../../../src/visualNovel/store';

jest.mock('../../../src/visualNovel/aiScene', () => {
  const actual = jest.requireActual('../../../src/visualNovel/aiScene');
  return { ...actual, generateGroundedScene: jest.fn() };
});

const mockGenerate = generateGroundedScene as jest.MockedFunction<typeof generateGroundedScene>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function startScene(view: ReturnType<typeof render>): void {
  fireEvent.press(view.getByTestId('vn-character-maya'));
  fireEvent.press(view.getByTestId('vn-length-3'));
  fireEvent.press(view.getByTestId('vn-start'));
}

beforeEach(async () => {
  mockGenerate.mockReset();
  await AsyncStorage.clear();
  useVisualNovelStore.setState(initialVisualNovelData());
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('VisualNovelScreen optional AI scene', () => {
  it('turns on AI scenes in setup and shows loading, then a ready scene from the guide', async () => {
    const request = deferred<string>();
    mockGenerate.mockReturnValueOnce(request.promise);
    const view = render(<VisualNovelScreen embedded />);
    expect(view.getByTestId('vn-ai-scene-toggle').props.accessibilityState.selected).toBeFalsy();
    expect(view.getByTestId('vn-ai-scene-help').props.children).toContain('Off.');
    fireEvent.press(view.getByTestId('vn-ai-scene-toggle'));
    expect(useVisualNovelStore.getState().aiScenes).toBe(true);
    expect(view.getByTestId('vn-ai-scene-toggle').props.accessibilityState.selected).toBe(true);
    expect(view.getByTestId('vn-ai-scene-help').props.children).toContain('grounded in the lesson source');
    fireEvent.press(view.getByTestId('vn-character-maya'));
    fireEvent.press(view.getByTestId('vn-length-3'));
    fireEvent.press(view.getByTestId('vn-start'));

    expect(view.getByTestId('vn-scene-description')).toBeTruthy();
    expect(view.getByText('Generate AI scene')).toBeTruthy();
    expect(StyleSheet.flatten(view.getByTestId('vn-ai-scene-generate').props.style).minHeight).toBeGreaterThanOrEqual(48);
    fireEvent.press(view.getByTestId('vn-ai-scene-generate'));

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'algebra-one-step' }), expect.objectContaining({ id: 'maya' }),
    );
    expect(view.getByTestId('vn-ai-scene-loading')).toBeTruthy();
    expect(view.getByTestId('vn-ai-scene-generate').props.accessibilityState.disabled).toBe(true);
    expect(view.getByText('Writing scene…')).toBeTruthy();
    expect(view.getByTestId('vn-scene-description')).toBeTruthy();

    request.resolve('Maya sets up two balanced scales.');
    await waitFor(() => expect(view.getByTestId('vn-ai-scene-text').props.children).toBe('Maya sets up two balanced scales.'));
    expect(view.queryByTestId('vn-ai-scene-loading')).toBeNull();
    expect(view.getByTestId('vn-ai-scene-label').props.children).toEqual([
      'AI scene · grounded in ', 'Atlas original notes: One-step equations',
    ]);
    expect(view.getByTestId('vn-ai-scene-grounding').props.children).toContain('built-in scene stays available');
    expect(view.getByTestId('vn-scene-description')).toBeTruthy();
    expect(view.getByTestId('vn-choice-guided')).toBeTruthy();
    expect(view.getByText('Write another AI scene')).toBeTruthy();
    expect(view.getByTestId('vn-ai-scene-generate').props.accessibilityState.disabled).toBe(false);
  });

  it('turns AI scenes on from the play button when off, then keeps the built-in scene and questions usable', async () => {
    const request = deferred<string>();
    mockGenerate.mockReturnValueOnce(request.promise);
    const view = render(<VisualNovelScreen embedded />);
    startScene(view);
    expect(useVisualNovelStore.getState().aiScenes).toBe(false);
    expect(view.getByTestId('vn-ai-scene-off').props.children).toContain('The built-in scene works offline.');
    expect(view.getByText('Turn on AI scene')).toBeTruthy();
    fireEvent.press(view.getByTestId('vn-ai-scene-generate'));
    expect(useVisualNovelStore.getState().aiScenes).toBe(true);
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('vn-ai-scene-loading')).toBeTruthy();
    expect(view.queryByTestId('vn-ai-scene-off')).toBeNull();

    request.resolve('Short scene.');
    await waitFor(() => expect(view.getByTestId('vn-ai-scene-text')).toBeTruthy());
    fireEvent.press(view.getByTestId('vn-choice-guided'));
    expect(view.getByTestId('vn-question')).toBeTruthy();
    expect(view.getByTestId('vn-progress-label').props.children).toBe('Question 1 of 3 · Easy');
    expect(view.getByTestId('vn-question-card')).toBeTruthy();
  });

  it('shows a plain error when no model is ready, allows retry, and never removes the offline lesson', async () => {
    mockGenerate.mockRejectedValueOnce(new Error('Could not write the AI scene: No text model is ready. Pick a model in Models.'));
    const view = render(<VisualNovelScreen embedded />);
    fireEvent.press(view.getByTestId('vn-ai-scene-toggle'));
    startScene(view);
    fireEvent.press(view.getByTestId('vn-ai-scene-generate'));
    await waitFor(() => expect(view.getByTestId('vn-ai-scene-error').props.children).toContain('No text model is ready.'));
    expect(view.queryByTestId('vn-ai-scene-text')).toBeNull();
    expect(view.getByTestId('vn-scene-description')).toBeTruthy();
    expect(view.getByTestId('vn-choice-guided')).toBeTruthy();
    expect(view.getByText('Try AI scene again')).toBeTruthy();
    expect(useVisualNovelStore.getState().activeSession?.phase).toBe('scene');
    expect(mockGenerate).toHaveBeenCalledTimes(1);

    mockGenerate.mockResolvedValueOnce('A retry scene grounded in the note.');
    fireEvent.press(view.getByTestId('vn-ai-scene-generate'));
    await waitFor(() => expect(view.getByTestId('vn-ai-scene-text').props.children).toBe('A retry scene grounded in the note.'));
    expect(view.queryByTestId('vn-ai-scene-error')).toBeNull();
    expect(mockGenerate).toHaveBeenCalledTimes(2);
    fireEvent.press(view.getByTestId('vn-choice-solo'));
    expect(view.getByTestId('vn-question')).toBeTruthy();
    expect(useVisualNovelStore.getState().activeSession?.action).toBe('solo');
  });
});
