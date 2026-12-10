/** The reader check as the person sees it on a draft: open the tool, run it, read where the reader gets lost. Only the model is faked. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DraftTools } from '../../../src/writing/DraftTools';

jest.mock('../../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async () => undefined) }));

const draft = 'The lease starts in May.\n\nThe deposit is the rent for two months, paid on signing.';

it('reader check sends the draft with numbered paragraphs and shows the reader findings', async () => {
  const { llmService } = require('../../../src/services/llm');
  const ask = jest.spyOn(llmService, 'generateResponse').mockResolvedValue('[P2] confused: "rent for two months" (no term given for the deposit)');

  const screen = render(<DraftTools projectId="proj-1" historyKey="proj-1:doc-1" topic="Lease" text={draft} />);
  fireEvent.press(screen.getByTestId('draft-open-reader'));
  fireEvent.press(screen.getByTestId('reader-check-run'));

  await waitFor(() => expect(screen.getByTestId('reader-check-result')).toBeTruthy());
  expect(screen.getByTestId('reader-check-result').props.children).toMatch(/^\[P2\] confused/);
  const sent = JSON.stringify(ask.mock.calls[0][0]);
  expect(sent).toContain('[P1] The lease starts in May.');
  expect(sent).toContain('[P2] The deposit is the rent for two months');
});
