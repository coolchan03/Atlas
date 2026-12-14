/**
 * Size and speed budgets on the coding screen: a coding run is measured, and the screen shows any file over its line budget
 * and the run time, or says the run was within budget. Fakes only the model call and the device file calls.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { runCodingTask } from '../../../src/coding/codingTool';
import { CodingRulesScreen } from '../../../src/coding/CodingRulesScreen';
import { useCodingRunMeasure } from '../../../src/coding/codingRunMeasure';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => {
  const readFile = jest.fn();
  // The coding tool reads whole files through readWholeText; here it reads the same fake files as readFile.
  const readWholeText = async (path: string) => { const text = String(await readFile(path)); return text.startsWith('File not found') ? null : text; };
  return { readFile, readWholeText, writeFile: jest.fn() };
});

const draftWith = (path: string, lines: number) => JSON.stringify({
  files: [{ path, content: Array.from({ length: lines }, (_, i) => `export const v${i} = ${i};`).join('\n'), summary: 'Generated module.' }],
});

beforeEach(() => {
  jest.clearAllMocks();
  useCodingRunMeasure.setState({ last: null });
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: x');
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote');
});

it('shows a generated file over its line budget on the coding screen', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce(draftWith('src/big.ts', 520));
  await runCodingTask('Generate a large module', { projectId: 'app-repo' });

  const screen = render(<CodingRulesScreen projectId="app-repo" />);
  expect(screen.getByTestId('coding-budget-flag').props.children).toMatch(/^src\/big\.ts has 520 lines \(budget \d+\)\.$/);
});

it('says the last run was within budget when every file and the run time fit', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce(draftWith('src/small.ts', 12));
  await runCodingTask('Add a small helper', { projectId: 'app-repo' });

  const screen = render(<CodingRulesScreen projectId="app-repo" />);
  expect(screen.getByTestId('coding-budget-ok').props.children.join('')).toMatch(/Within budget: 1 file, 0 s\./);
});
