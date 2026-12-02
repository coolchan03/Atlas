import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockSave = jest.fn(async () => 'Atlas-Emergency-medium.zip');
const mockFullNames = ['01_Medical.zip','02_Water.zip','03_Food.zip','04_Power.zip','05_Science.zip','06_Survival.zip','07_Crafts.zip','08_Reference.zip','09_Atlases.zip','90_Manuals.zip'];
let mockNames = mockFullNames;
jest.mock('../../src/atlasTools/atlasPacks', () => ({
  ...jest.requireActual('../../src/atlasTools/emergencyTiers'),
  listAtlasPacks: jest.fn(async () => mockNames.map((name) => ({ name, label: name, size: 50_000_000, url: 'u', updated: 't' }))),
  installAtlasPack: jest.fn(),
  saveTierToDrive: (...a: unknown[]) => (mockSave as any)(...a),
  atlasLibraryProjectId: () => 'p1',
}));
jest.mock('../../src/atlasTools/packImport', () => ({ importZipPack: jest.fn(async () => null) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) } }));

import { AtlasPacksSection } from '../../src/components/AtlasPacksSection';

it('shows how many packs and how big each package size is, and saves the chosen size to a drive', async () => {
  const view = render(<AtlasPacksSection />);
  await waitFor(() => expect(view.getByTestId('tier-size').props.children).toMatch(/0\/3 packs current, 150 MB/));
  fireEvent.press(view.getByTestId('tier-medium'));
  await waitFor(() => expect(view.getByTestId('tier-size').props.children).toMatch(/0\/5 packs current, 250 MB/));
  fireEvent.press(view.getByTestId('tier-full'));
  await waitFor(() => expect(view.getByTestId('tier-size').props.children).toMatch(/0\/10 packs current, 500 MB/));
  fireEvent.press(view.getByTestId('tier-medium'));
  fireEvent.press(view.getByTestId('tier-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect((mockSave.mock.calls[0] as any)[0]).toBe('medium');
});

it('prevents saving or installing a tier with missing subjects', async () => {
  mockNames = mockFullNames.filter(n => !n.startsWith('04_'));
  mockSave.mockClear();
  try {
    const view = render(<AtlasPacksSection />);
    await waitFor(() => expect(view.getByTestId('tier-size').props.children).toMatch(/0\/3 packs current/));
    fireEvent.press(view.getByTestId('tier-medium'));
    await waitFor(() => expect(view.getByText('Incomplete published tier: missing subject 04.')).toBeTruthy());
    expect(view.getByTestId('tier-add').props.accessibilityState?.disabled ?? view.getByTestId('tier-add').props.disabled).toBe(true);
    expect(view.getByTestId('tier-save').props.accessibilityState?.disabled ?? view.getByTestId('tier-save').props.disabled).toBe(true);
    fireEvent.press(view.getByTestId('tier-save'));
    expect(mockSave).not.toHaveBeenCalled();
  } finally {mockNames = mockFullNames;}
});
