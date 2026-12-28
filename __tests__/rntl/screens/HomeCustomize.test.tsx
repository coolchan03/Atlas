import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { HomeCustomizePanel, HomeReviewNotice } from '../../../src/screens/HomeScreen/HomeSections';
import { HOME_SECTIONS, migrateHomeLayout, useHomeLayout } from '../../../src/screens/HomeScreen/homeSections';
import { useHomeHidden } from '../../../src/screens/HomeScreen/homeHidden';
import { useNudges } from '../../../src/atlasTools/nudges';

const SECTION_IDS = new Set(HOME_SECTIONS.map((s) => `home-customize-${s.id}`));
const visibleIds = (view: ReturnType<typeof render>) => view.getAllByTestId(/^home-customize-/)
  .map((node) => String(node.props.testID))
  .filter((id) => SECTION_IDS.has(id))
  .map((id) => id.replace('home-customize-', ''));

beforeEach(() => {
  useHomeLayout.setState({ layout: {}, previous: null });
  useHomeHidden.setState({ hidden: [], previous: null });
  useNudges.setState({ homeStudy: true });
});

describe('Customize Home panel', () => {
  it('skips hidden neighbours when moving, puts hidden sections in a tray, and restores them', () => {
    const view = render(<HomeCustomizePanel onDone={jest.fn()} />);
    expect(visibleIds(view)).toEqual(HOME_SECTIONS.map((s) => s.id));
    fireEvent(view.getByTestId('home-show-tasks'), 'valueChange', false);
    expect(visibleIds(view)).not.toContain('tasks');
    expect(view.getByTestId('home-hidden-tasks')).toBeTruthy();
    fireEvent.press(view.getByTestId('home-up-pinned'));
    expect(visibleIds(view).slice(0, 3)).toEqual(['models', 'pinned', 'chats']);
    fireEvent.press(view.getByTestId('home-restore-tasks'));
    expect(visibleIds(view)).toContain('tasks');
    expect(view.queryByTestId('home-hidden-sections')).toBeNull();
  });

  it('moves sections to the top or bottom, undoes changes, resets defaults and undoes the reset', () => {
    const view = render(<HomeCustomizePanel onDone={jest.fn()} />);
    const defaults = HOME_SECTIONS.map((s) => s.id);
    fireEvent.press(view.getByTestId('home-bottom-models'));
    expect(visibleIds(view)[visibleIds(view).length - 1]).toBe('models');
    fireEvent.press(view.getByTestId('home-top-models'));
    expect(visibleIds(view)[0]).toBe('models');
    fireEvent.press(view.getByTestId('home-undo'));
    expect(visibleIds(view)[visibleIds(view).length - 1]).toBe('models');
    fireEvent.press(view.getByTestId('home-customize-reset'));
    expect(visibleIds(view)).toEqual(defaults);
    fireEvent.press(view.getByTestId('home-undo'));
    expect(visibleIds(view)[visibleIds(view).length - 1]).toBe('models');
  });

  it('lists hidden cards with Restore buttons and undoes the last card change', () => {
    useNudges.setState({ homeStudy: false });
    useHomeHidden.setState({ hidden: ['continue-learning'], previous: null });
    const view = render(<HomeCustomizePanel onDone={jest.fn()} />);
    expect(view.getByTestId('home-hidden-cards')).toBeTruthy();
    fireEvent.press(view.getByTestId('home-restore-card-study-card'));
    expect(useNudges.getState().homeStudy).toBe(true);
    expect(view.queryByTestId('home-hidden-card-study-card')).toBeNull();
    fireEvent.press(view.getByTestId('home-restore-card-continue-learning'));
    expect(useHomeHidden.getState().hidden).toEqual([]);
    act(() => { useHomeHidden.getState().hide('continue-learning'); });
    expect(view.getByTestId('home-hidden-card-continue-learning')).toBeTruthy();
    fireEvent.press(view.getByTestId('home-cards-undo'));
    expect(useHomeHidden.getState().hidden).toEqual([]);
  });

  it('shows the migration review notice once and dismisses it', () => {
    useHomeLayout.setState({ layout: migrateHomeLayout({ order: ['chats', 'models'], hidden: ['tools'] }, 1), previous: null });
    const view = render(<HomeCustomizePanel onDone={jest.fn()} />);
    expect(view.getByTestId('home-review-notice')).toBeTruthy();
    fireEvent.press(view.getByTestId('home-review-dismiss'));
    expect(view.queryByTestId('home-review-notice')).toBeNull();
    expect(useHomeLayout.getState().layout.reviewNotice).toBe(false);
  });

  it('offers review and dismiss on the Home migration banner', () => {
    const onReview = jest.fn();
    useHomeLayout.setState({ layout: { reviewNotice: true }, previous: null });
    const view = render(<HomeReviewNotice onReview={onReview} />);
    expect(view.getByTestId('home-review-banner')).toBeTruthy();
    fireEvent.press(view.getByTestId('home-review-open'));
    expect(onReview).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId('home-review-dismiss-banner'));
    expect(view.queryByTestId('home-review-banner')).toBeNull();
  });
});
