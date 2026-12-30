/**
 * Model fit preview (Phase 1 item 13): a download card shows whether the model fits the device.
 * An 8GB phone has a budget of about 4.8GB. A 9GB model is over it and shows the warning; a 2GB model fits.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ModelFitNotice } from '../../../src/components/ModelFitNotice';

const GB = 1024 ** 3;
const EIGHT_GB_MB = 8 * 1024;

describe('ModelFitNotice', () => {
  it('shows a warning when the model is over the device memory budget', () => {
    const screen = render(<ModelFitNotice sizeBytes={9 * GB} totalRamMB={EIGHT_GB_MB} />);
    expect(screen.getByTestId('model-fit-warning')).toBeTruthy();
    expect(screen.getByText(/Over this device's memory budget/)).toBeTruthy();
    expect(screen.queryByTestId('model-fit-ok')).toBeNull();
  });

  it('shows the fit and a rough speed when the model fits', () => {
    const screen = render(<ModelFitNotice sizeBytes={2 * GB} totalRamMB={EIGHT_GB_MB} />);
    expect(screen.getByTestId('model-fit-ok')).toBeTruthy();
    expect(screen.getByText(/Fits this device/)).toBeTruthy();
    expect(screen.getByText(/tok\/s \(estimate\)/)).toBeTruthy();
    expect(screen.queryByTestId('model-fit-warning')).toBeNull();
  });
});

it('says nothing for a file whose size is not known', () => {
  const React = require('react');
  const { render } = require('@testing-library/react-native');
  const { ModelFitNotice } = require('../../../src/components/ModelFitNotice');
  const view = render(React.createElement(ModelFitNotice, { sizeBytes: 0, totalRamMB: 16000 }));
  expect(view.queryByTestId('model-fit-ok')).toBeNull();
  expect(view.queryByTestId('model-fit-warning')).toBeNull();
});
