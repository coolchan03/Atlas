import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { WhyAnswerSheet } from '../../../src/components/WhyAnswerSheet';
import { undoRun } from '../../../src/services/undo/undoLog';

jest.mock('../../../src/services/undo/undoLog', () => ({
  undoRun: jest.fn(async () => ['Undone: /w/a.ts']),
}));

const mockedUndo = undoRun as jest.Mock;

beforeEach(() => {
  mockedUndo.mockReset();
  mockedUndo.mockResolvedValue(['Undone: /w/a.ts']);
});

const meta = (extra: Record<string, unknown> = {}) => ({
  gpu: false, gpuBackend: 'CPU', modelName: 'Test Model', ...extra,
}) as never;

describe('WhyAnswerSheet receipt and undo', () => {
  it('shows each tool call of the reply with its status and short summary', () => {
    const view = render(
      <WhyAnswerSheet
        visible
        onClose={jest.fn()}
        sources={[]}
        meta={meta({
          toolsUsed: [
            { name: 'web_search', status: 'ok', summary: 'Found 2 results.' },
            { name: 'run_shell', status: 'error', summary: 'Command timed out.' },
            { name: 'read_file', status: 'empty', summary: 'Nothing came back.' },
          ],
        })}
      />,
    );
    expect(view.getByTestId('why-tools')).toBeTruthy();
    expect(view.getByTestId('why-tool-0').props.children).toBe('web_search — worked: Found 2 results.');
    expect(view.getByTestId('why-tool-1').props.children).toBe('run_shell — failed: Command timed out.');
    expect(view.getByTestId('why-tool-2').props.children).toBe('read_file — gave nothing back: Nothing came back.');
    expect(view.queryByTestId('why-undo-run')).toBeNull();
  });

  it('shows no tool section when nothing was recorded, and no undo button without a run', () => {
    const view = render(<WhyAnswerSheet visible onClose={jest.fn()} sources={[]} meta={meta()} />);
    expect(view.queryByTestId('why-tools')).toBeNull();
    expect(view.queryByTestId('why-undo-run')).toBeNull();
    expect(view.getByTestId('why-answer')).toBeTruthy();
  });

  it('undoes the whole run and shows the result lines, then hides the button', async () => {
    const view = render(<WhyAnswerSheet visible onClose={jest.fn()} sources={[]} meta={meta({ undoRun: 'turn-7', toolsUsed: [] })} />);
    fireEvent.press(view.getByTestId('why-undo-run'));
    await waitFor(() => expect(mockedUndo).toHaveBeenCalledWith('turn-7'));
    expect(await view.findByTestId('why-undo-note')).toHaveTextContent('Undone: /w/a.ts');
    expect(view.queryByTestId('why-undo-run')).toBeNull();
  });

  it('says so plainly when the run changed no files', async () => {
    mockedUndo.mockResolvedValue([]);
    const view = render(<WhyAnswerSheet visible onClose={jest.fn()} sources={[]} meta={meta({ undoRun: 'turn-8' })} />);
    fireEvent.press(view.getByTestId('why-undo-run'));
    expect(await view.findByTestId('why-undo-note')).toHaveTextContent(/nothing to undo/i);
    expect(view.queryByTestId('why-undo-run')).toBeNull();
  });
});
