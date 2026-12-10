/** The person describes the reader, and the model reads the draft as that reader. Only the model is faked. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DraftTools } from '../../../src/writing/DraftTools';

jest.mock('../../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async () => undefined) }));

const draft = 'The lease starts in May.\n\nThe deposit is the rent for two months, paid on signing.';

it('the reader the person describes is named in the prompt sent to the model', async () => {
  const { llmService } = require('../../../src/services/llm');
  const ask = jest.spyOn(llmService, 'generateResponse').mockResolvedValue('[P2] confused: "rent for two months"');

  const screen = render(<DraftTools projectId="proj-1" historyKey="proj-1:doc-1" topic="Lease" text={draft} />);
  fireEvent.press(screen.getByTestId('draft-open-reader'));
  fireEvent.changeText(screen.getByTestId('reader-check-name'), 'Priya, a nurse');
  fireEvent.changeText(screen.getByTestId('reader-check-goal'), 'to decide whether to sign');
  fireEvent.press(screen.getByTestId('reader-check-run'));

  await waitFor(() => expect(screen.getByTestId('reader-check-result')).toBeTruthy());
  const sent = JSON.stringify(ask.mock.calls[0][0]);
  expect(sent).toContain('You are reading this draft as Priya, a nurse.');
  expect(sent).toContain('Reason for reading: to decide whether to sign');
});
