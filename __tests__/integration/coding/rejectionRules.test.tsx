/**
 * Learning from rejections, end to end: a coding task holds a package change, the person rejects it on the approval card
 * with a reason, and the next coding task in that repo sends the reason to the model. Another repo does not get it.
 * Fakes only the model call and the device file calls.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { runCodingTask } from '../../../src/coding/codingTool';
import { DependencyApprovalCard } from '../../../src/coding/DependencyApprovalCard';
import { useRejectionRules } from '../../../src/coding/rejectionRuleStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => {
  const readFile = jest.fn();
  // The coding tool reads whole files through readWholeText; here it reads the same fake files as readFile.
  const readWholeText = async (path: string) => { const text = String(await readFile(path)); return text.startsWith('File not found') ? null : text; };
  return { readFile, readWholeText, writeFile: jest.fn() };
});

const packageDraft = JSON.stringify({ files: [{ path: 'package.json', content: '{"dependencies":{"left-pad":"1.3.0"}}', summary: 'adds left-pad' }] });
const plainDraft = JSON.stringify({ files: [{ path: 'src/totals.ts', content: 'export const total = 0;', summary: 'Totals stub.' }] });

beforeEach(() => {
  jest.clearAllMocks();
  useRejectionRules.setState({ rules: [] });
  (DT.readFile as jest.Mock).mockImplementation(async (path: string) => (path === 'package.json' ? '{"dependencies":{}}' : 'File not found: x'));
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote');
});

it('saves the reason for a rejected change as a rule for its repo, and sends it in the next task of that repo', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce(packageDraft);
  const held = await runCodingTask('Add a padding helper', { projectId: 'app-repo' });
  const id = /\((held-\d+)\)/.exec(held)?.[1];
  expect(id).toBeTruthy();

  const screen = render(<DependencyApprovalCard />);
  fireEvent.changeText(await screen.findByTestId(`held-reason-${id}`), 'Do not add packages; use the built-in padStart.');
  fireEvent.press(screen.getByTestId(`held-reject-${id}`));
  await waitFor(() => expect(screen.queryByTestId(`held-${id}`)).toBeNull());
  expect(useRejectionRules.getState().rules.map((r) => r.text)).toEqual(['Do not add packages; use the built-in padStart.']);

  (completeSmallTask as jest.Mock).mockResolvedValueOnce(plainDraft);
  await runCodingTask('Add a totals helper', { projectId: 'app-repo' });
  const sentInRepo = (completeSmallTask as jest.Mock).mock.calls[1][0][0].content as string;
  expect(sentInRepo).toContain('Rules from changes the person rejected in this repo');
  expect(sentInRepo).toContain('- Do not add packages; use the built-in padStart.');

  (completeSmallTask as jest.Mock).mockResolvedValueOnce(plainDraft);
  await runCodingTask('Add a totals helper', { projectId: 'other-repo' });
  const sentElsewhere = (completeSmallTask as jest.Mock).mock.calls[2][0][0].content as string;
  expect(sentElsewhere).not.toContain('padStart');
});
