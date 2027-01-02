/** Model filter chips expose button roles and selected states to screen readers. */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { TextFiltersSection } from '../../../src/screens/ModelsScreen/TextFiltersSection';
import { ImageFilterBar } from '../../../src/screens/ModelsScreen/ImageFilterBar';
import { initialFilterState } from '../../../src/screens/ModelsScreen/constants';

const noop = () => undefined;

describe('model filter accessibility', () => {
  it('text filter choices are buttons with their selection state', () => {
    const view = render(
      <TextFiltersSection
        filterState={{ ...initialFilterState, type: 'text', expandedDimension: 'type' }}
        hasActiveFilters={false}
        clearFilters={noop}
        toggleFilterDimension={noop}
        toggleOrg={noop}
        setTypeFilter={jest.fn()}
        setSourceFilter={noop}
        setSizeFilter={noop}
        setQuantFilter={noop}
      />,
    );
    const typeOptions = view.getAllByRole('button');
    const textChoice = typeOptions.find((node) => node.props.accessibilityState?.selected === true);
    expect(textChoice).toBeTruthy();
    expect(view.getByTestId('filter-pill-type').props.accessibilityState).toEqual({ expanded: true });
  });

  it('image filter choices are buttons that report which one is selected', () => {
    const setSdVersionFilter = jest.fn();
    const setStyleFilter = jest.fn();
    const isIos = Platform.OS === 'ios';
    const view = render(
      <ImageFilterBar
        backendFilter="all"
        setBackendFilter={noop}
        styleFilter="all"
        setStyleFilter={setStyleFilter}
        sdVersionFilter="all"
        setSdVersionFilter={setSdVersionFilter}
        imageFilterExpanded={isIos ? 'sdVersion' : 'style'}
        setImageFilterExpanded={noop}
        hasActiveImageFilters={false}
        clearImageFilters={noop}
        setUserChangedBackendFilter={noop}
      />,
    );
    const choices = view.getAllByRole('button').filter((node) => node.props.accessibilityState?.selected !== undefined);
    expect(choices.length).toBeGreaterThan(0);
    for (const choice of choices) expect(choice.props.accessibilityRole).toBe('button');
    fireEvent.press(choices[0]);
    expect(isIos ? setSdVersionFilter : setStyleFilter).toHaveBeenCalled();
  });
});
