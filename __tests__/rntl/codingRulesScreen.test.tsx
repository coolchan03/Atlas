import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { CodingRulesScreen } from '../../src/coding/CodingRulesScreen';
import * as DT from '../../src/atlasTools/deviceTools';

jest.mock('../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn() }));

const files: Record<string, string> = {
  'CODING_RULES.md': 'Use TypeScript strict mode.',
  'CODING_MEMORY_proj1.md': '- Do not add a date library.\n',
};

it('shows the project rules and memory notes, and saves edited rules back to CODING_RULES.md', async () => {
  (DT.readFile as jest.Mock).mockImplementation(async (path: string) => files[path] ?? 'File not found');
  (DT.writeFile as jest.Mock).mockResolvedValue('ok');
  const screen = render(<CodingRulesScreen projectId="proj1" />);

  await waitFor(() => expect(screen.getByDisplayValue('Use TypeScript strict mode.')).toBeTruthy());
  expect(screen.getByText('- Do not add a date library.')).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('coding-rules-input'), 'Use TypeScript strict mode. Keep files under 500 lines.');
  fireEvent.press(screen.getByTestId('coding-rules-save'));

  await waitFor(() => expect(DT.writeFile).toHaveBeenCalledWith('CODING_RULES.md', 'Use TypeScript strict mode. Keep files under 500 lines.\n', false));
});
