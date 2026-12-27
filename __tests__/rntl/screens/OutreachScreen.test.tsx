import React from 'react';
import { Linking, Clipboard } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { NavigationRouteContext } from '@react-navigation/native';
import { OutreachScreen } from '../../../src/outreach/OutreachScreen';
import { useOutreach } from '../../../src/outreach/outreachStore';

jest.mock('../../../src/practice/practiceWriting', () => ({
  draftOutreach: jest.fn(async () => 'Hi Elena, I saw your team page and had one idea for fewer missed calls.'),
}));

const seeded = (projectId?: string) => {
  useOutreach.getState().add({
    name: 'Elena Park', company: 'Harbor Dental', email: 'elena@harbordental.example',
    source: 'https://harbordental.example/team', notes: 'Front desk lead',
  }, projectId);
  return useOutreach.getState().getProspects(projectId)[0];
};

const renderWithProject = (projectId?: string) => render(
  <NavigationRouteContext.Provider value={projectId ? ({ params: { projectId } } as never) : undefined}>
    <OutreachScreen />
  </NavigationRouteContext.Provider>,
);

beforeEach(() => useOutreach.setState({ byProject: {} }));
afterEach(() => jest.restoreAllMocks());

describe('OutreachScreen', () => {
  it('adds a prospect from the form and shows it in the summary', () => {
    const view = renderWithProject();
    expect(view.getByTestId('outreach-summary').props.children).toMatch(/0 new/);
    fireEvent.changeText(view.getByTestId('outreach-name'), 'Elena Park');
    fireEvent.changeText(view.getByTestId('outreach-email'), 'elena@harbordental.example');
    fireEvent.changeText(view.getByTestId('outreach-source'), 'https://harbordental.example/team');
    fireEvent.press(view.getByTestId('outreach-add'));
    expect(useOutreach.getState().getProspects()).toHaveLength(1);
    expect(view.getByTestId('outreach-summary').props.children).toMatch(/1 new/);
    expect(view.getByTestId('outreach-note').props.children).toMatch(/Saved Elena Park/);
    fireEvent.changeText(view.getByTestId('outreach-name'), 'Elena Again');
    fireEvent.changeText(view.getByTestId('outreach-email'), 'elena@harbordental.example');
    fireEvent.press(view.getByTestId('outreach-add'));
    expect(view.getByTestId('outreach-note').props.children).toMatch(/already on the list/);
  });

  it('drafts with AI, approves, opens the mail app and marks sent', async () => {
    const p = seeded();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const view = renderWithProject();
    fireEvent.press(view.getByTestId(`outreach-draft-${p.id}`));
    await waitFor(() => expect(useOutreach.getState().getProspects()[0].stage).toBe('drafted'));
    expect(view.getByTestId(`outreach-body-${p.id}`).props.value).toMatch(/Hi Elena/);
    fireEvent.press(view.getByTestId(`outreach-approve-${p.id}`));
    expect(useOutreach.getState().getProspects()[0].stage).toBe('approved');
    fireEvent.press(view.getByTestId(`outreach-mail-${p.id}`));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(String(open.mock.calls[0][0])).toMatch(/^mailto:elena@harbordental\.example\?subject=&body=Hi%20Elena/);
    fireEvent.press(view.getByTestId(`outreach-sent-${p.id}`));
    expect(useOutreach.getState().getProspects()[0].stage).toBe('sent');
    fireEvent.press(view.getByTestId(`outreach-replied-${p.id}`));
    expect(useOutreach.getState().getProspects()[0].stage).toBe('replied');
  });

  it('blocks email after an opt-out and copies the message when there is no mail app', async () => {
    const p = seeded();
    const put = useOutreach.getState().put;
    put({ ...p, stage: 'approved', subject: 'Hello', draft: 'A ready message.' });
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
    const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => {});
    const view = renderWithProject();
    fireEvent.press(view.getByTestId(`outreach-mail-${p.id}`));
    await waitFor(() => expect(copy).toHaveBeenCalledWith('A ready message.'));
    fireEvent.press(view.getByTestId(`outreach-optout-${p.id}`));
    expect(useOutreach.getState().getProspects()[0].stage).toBe('opt_out');
    expect(view.queryByTestId(`outreach-mail-${p.id}`)).toBeNull();
    expect(view.getByText(/Opted out\. No drafts or email/)).toBeTruthy();
  });

  it('keeps lists apart when opened from a project', () => {
    seeded('project-a');
    const view = renderWithProject('project-b');
    expect(view.getByText(/No prospects yet/)).toBeTruthy();
    expect(view.getByTestId('outreach-summary').props.children).toMatch(/0 new/);
  });
});
