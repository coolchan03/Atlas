/** Source decay on a draft as the person sees it: nothing is requested until they press Check links, then each cited page is reported. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DraftTools } from '../../../src/writing/DraftTools';

const draft = 'The rule is in the guide (https://guide.example/rules). The old figures are at https://stats.example/2019.';

it('checks the cited links only when asked, and reports each one as still there or gone with an archive lookup', async () => {
  const realFetch = global.fetch;
  const fetchMock = jest.fn(async (url: string) => (
    url.includes('guide.example')
      ? { status: 200, url }
      : { status: 404, url }
  ));
  global.fetch = fetchMock as unknown as typeof fetch;
  try {
    const screen = render(<DraftTools projectId="proj-1" historyKey="proj-1:doc-1" topic="Rules" text={draft} />);
    fireEvent.press(screen.getByTestId('draft-open-links'));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('link-check-run'));
    await waitFor(() => expect(screen.getByTestId('link-row-1')).toBeTruthy());

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('link-row-0').props.children[0].props.children).toBe('Still there: https://guide.example/rules');
    expect(screen.getByTestId('link-row-1').props.children[0].props.children).toBe('Gone: look for an archived copy: https://stats.example/2019');
    expect(screen.getByTestId('link-archive-1').props.children).toBe('Archived copy: https://web.archive.org/web/2/https://stats.example/2019');
  } finally {
    global.fetch = realFetch;
  }
});
