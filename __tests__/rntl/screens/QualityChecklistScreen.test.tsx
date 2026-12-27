import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Clipboard } from 'react-native';
import { QualityChecklistScreen } from '../../../src/screens/QualityChecklistScreen';

const checks = [
  { id: 'coding', name: 'Coding: run code', run: async () => ({ status: 'pass' as const, detail: 'The code sandbox ran JavaScript.' }) },
  { id: 'book', name: 'Book writing: book stages', run: async () => ({ status: 'fail' as const, detail: 'A stage was skipped.' }) },
  { id: 'screen-control', name: 'Computer control: screen tools', run: async () => ({ status: 'skip' as const, detail: 'Screen control is only in the Windows app.' }) },
];

describe('QualityChecklistScreen', () => {
  it('runs the checks on open and shows what passed, failed or was skipped', async () => {
    const { getByTestId, getByText } = render(<QualityChecklistScreen checks={checks} />);
    await waitFor(() => expect(getByTestId('quality-check-summary')).toBeTruthy());
    expect(getByText('1 failed, 1 passed, 1 skipped.')).toBeTruthy();
    expect(getByText('The code sandbox ran JavaScript.')).toBeTruthy();
    expect(getByText('A stage was skipped.')).toBeTruthy();
    expect(getByText('Screen control is only in the Windows app.')).toBeTruthy();
    expect(getByTestId('quality-check-coding')).toBeTruthy();
    expect(getByTestId('quality-check-coding-time')).toBeTruthy();
    expect(getByTestId('quality-check-total')).toBeTruthy();
  });

  it('copies the test report', async () => {
    const spy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined as any);
    const { getByTestId } = render(<QualityChecklistScreen checks={checks} />);
    await waitFor(() => expect(getByTestId('quality-check-copy')).toBeTruthy());
    fireEvent.press(getByTestId('quality-check-copy'));
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('PASS Coding: run code'));
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('FAIL Book writing: book stages'));
    spy.mockRestore();
  });

  it('runs the overnight review and keeps its own report label', async () => {
    const spy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined as any);
    const reviewSuite = [
      { id: 'review-memory', name: 'Memory: model remembers a fact', run: async () => ({ status: 'pass' as const, detail: 'The fact was saved and removed.' }) },
    ];
    const { getByTestId, getByText } = render(<QualityChecklistScreen checks={checks} reviewSuite={reviewSuite} />);
    await waitFor(() => expect(getByTestId('quality-check-summary')).toBeTruthy());
    fireEvent.press(getByTestId('quality-review-run'));
    await waitFor(() => expect(getByTestId('quality-check-review-memory')).toBeTruthy());
    expect(getByTestId('quality-check-report-label').props.children).toBe('Overnight review');
    expect(getByTestId('quality-check-coding')).toBeTruthy();
    expect(getByText('1 failed, 2 passed, 1 skipped.')).toBeTruthy();
    fireEvent.press(getByTestId('quality-check-copy'));
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('Overnight review: 1 failed, 2 passed, 1 skipped.'));
    spy.mockRestore();
  });
});
