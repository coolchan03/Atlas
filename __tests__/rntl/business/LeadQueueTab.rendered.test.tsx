/**
 * Lead queue tab: evidence and review flags are visible, stage and next-step updates write to the store,
 * the brand-voice draft stays review-only with Copy, the weekly review shows entered numbers, and search
 * reports skipped project-record duplicates. The search module is mocked because the network is the boundary.
 */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LeadQueueTab } from '../../../src/practice/LeadQueueTab';
import { useLeads, type StoredLead } from '../../../src/leads/leadStore';
import { useBusinessProfiles, EMPTY_BUSINESS_PROFILE } from '../../../src/business/businessProfile';
import { runLeadSearch } from '../../../src/leads/runLeadSearch';

jest.mock('../../../src/leads/runLeadSearch', () => ({
  defaultLeadQuery: () => 'bookkeeping for bakeries',
  leadSourceLabel: (s: string) => ({ reddit: 'Reddit', web: 'Public web' }[s] ?? 'Public web'),
  runLeadSearch: jest.fn(),
}));

const mockedSearch = runLeadSearch as jest.MockedFunction<typeof runLeadSearch>;

const makeLead = (patch: Partial<StoredLead>): StoredLead => ({
  id: 'l1', title: 'Need a bookkeeper for my bakery', url: 'https://www.reddit.com/r/smallbusiness/comments/l1/x/',
  source: 'reddit', place: 'r/smallbusiness', snippet: 'Behind on monthly bookkeeping.', query: 'bookkeeping',
  foundAt: new Date(2026, 11, 20, 10, 0, 0).getTime(), retrievedAt: new Date(2026, 11, 20, 10, 0, 0).getTime(),
  accessScope: 'public-only', qualification: { query: 'bookkeeping', matchedTerms: ['bookkeeping'], score: 1, basis: 'query-match' },
  status: 'new', ...patch,
});

const direct = makeLead({
  id: 'l1', queueStatus: 'new', fitConfidence: 0.78, evidenceKind: 'direct', reviewState: 'clear',
  evidenceQuote: 'Behind on monthly bookkeeping.', fitRationale: 'Direct evidence: the post states a need. Matches profile words: bookkeeping.',
  fitReasons: ['Matches profile words: bookkeeping.'], matchedProfileTerms: ['bookkeeping'],
});
const inferred = makeLead({
  id: 'l2', title: 'Austin bakery opens a second counter', url: 'https://facebook.com/groups/austin/posts/2', source: 'web',
  place: 'Facebook', snippet: 'New counter this spring.', queueStatus: 'new', fitConfidence: 0.15, evidenceKind: 'inferred',
  reviewState: 'needs-review', fitRationale: 'Inferred match only: no explicit request was found, so a person should review it.',
});

beforeEach(() => {
  useLeads.setState({ byProject: { p1: [direct, inferred] }, lastCheckedAt: {}, searchRuns: {} });
  useBusinessProfiles.setState({
    byProject: { p1: { ...EMPTY_BUSINESS_PROFILE, businessName: 'Example Advisory', services: ['monthly bookkeeping'], idealClients: ['small bakeries'], brandVoice: 'plain and warm' } },
  });
  mockedSearch.mockReset();
});

it('shows evidence, confidence and review flags, and lets a person update the queue stage and next step', () => {
  render(<LeadQueueTab projectId="p1" />);
  expect(screen.getByText('Need a bookkeeper for my bakery')).toBeTruthy();
  expect(screen.getByText('Direct evidence · Fit 78%')).toBeTruthy();
  expect(screen.getByText('Inferred match · Fit 15%')).toBeTruthy();
  expect(screen.getByTestId('biz-leads-fit-l1').props.children).toContain('Direct evidence');
  expect(screen.getByTestId('biz-leads-review-l2').props.children).toBe('Needs human review');
  expect(screen.getByTestId('biz-leads-source-l1').props.children).toContain('reddit.com');

  fireEvent.press(screen.getByTestId('biz-leads-stage-l1-qualified'));
  expect(useLeads.getState().leads('p1').find((l) => l.id === 'l1')).toMatchObject({ queueStatus: 'qualified' });

  fireEvent.press(screen.getByTestId('biz-leads-reviewed-l2'));
  expect(useLeads.getState().leads('p1').find((l) => l.id === 'l2')?.reviewState).toBe('clear');
});

it('rejects a bad due date and saves a valid next step with owner and due date', () => {
  render(<LeadQueueTab projectId="p1" />);
  fireEvent.changeText(screen.getByTestId('biz-leads-next-l1'), 'Call Rosa about books');
  fireEvent.changeText(screen.getByTestId('biz-leads-due-l1'), '2026-13-40');
  fireEvent.press(screen.getByTestId('biz-leads-save-next-l1'));
  expect(screen.getByTestId('biz-leads-error-l1').props.children).toContain('YYYY-MM-DD');
  expect(useLeads.getState().leads('p1').find((l) => l.id === 'l1')?.nextStepDue).toBeUndefined();

  fireEvent.changeText(screen.getByTestId('biz-leads-due-l1'), '2026-12-31');
  fireEvent.changeText(screen.getByTestId('biz-leads-owner-l1'), 'Sam');
  fireEvent.press(screen.getByTestId('biz-leads-save-next-l1'));
  expect(useLeads.getState().leads('p1').find((l) => l.id === 'l1')).toMatchObject({ nextStep: 'Call Rosa about books', nextStepDue: '2026-12-31', owner: 'Sam' });
  expect(screen.getByTestId('biz-leads-note-l1').props.children).toContain('Next step saved');
});

it('drafts outreach in the saved brand voice, saves it on the lead, and copies it for the person to send', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  render(<LeadQueueTab projectId="p1" />);
  fireEvent.press(screen.getByTestId('biz-leads-draft-l1'));
  const draftInput = screen.getByTestId('biz-leads-draft-text-l1');
  expect(draftInput.props.value).toContain('Subject: About your post: Need a bookkeeper for my bakery');
  expect(draftInput.props.value).toContain('Example Advisory');
  expect(draftInput.props.value).toContain('monthly bookkeeping');
  expect(draftInput.props.value).toContain('Behind on monthly bookkeeping.');
  expect(useLeads.getState().leads('p1').find((l) => l.id === 'l1')?.outreachDraft).toContain('Example Advisory');
  expect(screen.getByTestId('biz-leads-note-l1').props.children).toContain('Atlantis does not send messages');

  fireEvent.press(screen.getByTestId('biz-leads-copy-l1'));
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Example Advisory'));
  expect(screen.getByTestId('biz-leads-note-l1').props.children).toContain('Nothing is sent automatically');
  copy.mockRestore();
});

it('shows the weekly pipeline review and adds numbers the person enters without inventing figures', () => {
  render(<LeadQueueTab projectId="p1" />);
  expect(screen.getByTestId('biz-leads-weekly')).toBeTruthy();
  expect(screen.getByText(/No revenue entered; revenue stays blank/)).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('biz-leads-metric-replies'), '3');
  fireEvent.changeText(screen.getByTestId('biz-leads-metric-meetings'), '2');
  fireEvent.changeText(screen.getByTestId('biz-leads-metric-signed'), '1');
  fireEvent.changeText(screen.getByTestId('biz-leads-metric-revenue'), '500');
  expect(screen.getByText(/Replies: 3\. Meetings: 2\. Signed work: 1\. Revenue: 500\.00 \(entered\)\./)).toBeTruthy();
});

it('runs the public search and reports skipped project-record duplicates without saying anything was sent', async () => {
  mockedSearch.mockResolvedValue({
    query: 'bookkeeping for bakeries', kind: 'clients', found: [direct as never, inferred as never], fresh: [direct as never],
    failed: [], receivedAt: 1, profileUsed: true,
    duplicates: [{ title: 'Old post', url: 'https://reddit.com/x', kind: 'client', name: 'Rosa Cafe' }],
  });
  render(<LeadQueueTab projectId="p1" />);
  expect(screen.getByTestId('biz-leads-query').props.value).toBe('bookkeeping for bakeries');
  fireEvent.press(screen.getByTestId('biz-leads-search'));
  await waitFor(() => expect(screen.getByTestId('biz-leads-search-message').props.children).toContain('Found 2 public leads (1 new).'));
  expect(screen.getByTestId('biz-leads-search-message').props.children).toContain('1 already in your records were skipped.');
  expect(screen.getByTestId('biz-leads-search-message').props.children).toContain('Nothing was sent.');
  expect(mockedSearch).toHaveBeenCalledWith({ query: 'bookkeeping for bakeries', kind: 'clients', projectId: 'p1' });
});
