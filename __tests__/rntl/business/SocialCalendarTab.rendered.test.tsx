jest.mock('../../../src/services/rag', () => ({ ragService: { saveProjectNote: jest.fn(async () => 1) } }));
import React from 'react';
import { Clipboard } from 'react-native';
import RNFS from 'react-native-fs';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SocialCalendarTab, CALENDAR_PROJECT_DOC_NAME } from '../../../src/practice/SocialCalendarTab';
import { useBusinessProfiles, getBusinessProfile, EMPTY_BUSINESS_PROFILE } from '../../../src/business/businessProfile';
import { SOCIAL_CALENDAR_CSV_COLUMNS } from '../../../src/business/socialCalendarCsv';

const { ragService } = require('../../../src/services/rag') as { ragService: { saveProjectNote: jest.Mock } };
const header = SOCIAL_CALENDAR_CSV_COLUMNS.join(',');

beforeEach(() => {
  useBusinessProfiles.setState({ byProject: {} });
  ragService.saveProjectNote.mockClear();
  (RNFS.writeFile as jest.Mock).mockClear();
  jest.restoreAllMocks();
});

function seedProfile() {
  useBusinessProfiles.getState().saveProfile('p1', {
    ...EMPTY_BUSINESS_PROFILE,
    businessName: 'Example Advisory', services: ['Tax planning'], idealClients: ['Restaurant owners'],
    goals: ['5 discovery calls'], timezone: 'America/Chicago', platforms: ['LinkedIn'],
  });
}

async function buildOneWeek() {
  const screen = render(<SocialCalendarTab projectId="p1" />);
  fireEvent.changeText(screen.getByTestId('biz-calendar-start'), '2026-04-06');
  fireEvent.changeText(screen.getByTestId('biz-calendar-weeks'), '1');
  fireEvent.changeText(screen.getByTestId('biz-calendar-posts'), '2');
  fireEvent.press(screen.getByTestId('biz-calendar-generate'));
  await waitFor(() => expect(screen.getByTestId('biz-calendar-row-0')).toBeTruthy());
  return screen;
}

it('builds an editable LinkedIn calendar from the saved profile with honest timing labels', async () => {
  seedProfile();
  const screen = await buildOneWeek();
  // Defaults came from the saved Business Profile.
  expect(screen.getByTestId('biz-calendar-platforms').props.value).toBe('LinkedIn');
  expect(screen.getByTestId('biz-calendar-objective').props.value).toBe('5 discovery calls');
  expect(screen.getByTestId('biz-calendar-audience').props.value).toBe('Restaurant owners');
  expect(screen.getByTestId('biz-calendar-timezone').props.value).toBe('America/Chicago');
  expect(screen.getByTestId('biz-calendar-row-1')).toBeTruthy();
  expect(screen.getByTestId('biz-calendar-timing-0')).toBeTruthy();
  expect(screen.getByText('LinkedIn: Benchmark starting point')).toBeTruthy();
  expect(screen.getByText(/Source: Atlantis platform benchmark baseline/)).toBeTruthy();
  expect(screen.getByText(/Published\/updated: 2026-12-29/)).toBeTruthy();
  expect(screen.getAllByText(/Audience: Restaurant owners\. Region: all\. Time zone: America\/Chicago\./).length).toBeGreaterThan(0);
  expect(screen.getByTestId('biz-calendar-csv-preview').props.children.startsWith(header)).toBe(true);
  expect(screen.getByTestId('biz-calendar-message').props.children).toMatch(/Built 2 editable rows from 2026-04-06 to 2026-04-12/);
});

it('edits a row, copies, downloads and saves the edited CSV to the project', async () => {
  seedProfile();
  const setString = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const screen = await buildOneWeek();
  const edited = 'Edited, "quoted" caption\nSecond line';
  fireEvent.changeText(screen.getByTestId('biz-calendar-caption-0'), edited);
  fireEvent.changeText(screen.getByTestId('biz-calendar-status-0'), 'approved');

  fireEvent.press(screen.getByTestId('biz-calendar-copy'));
  expect(setString).toHaveBeenCalledTimes(1);
  const copied = setString.mock.calls[0][0] as string;
  expect(copied.startsWith(header)).toBe(true);
  expect(copied).toContain('"Edited, ""quoted"" caption\nSecond line"');
  expect(copied).toContain('approved');
  expect(screen.getByTestId('biz-calendar-message').props.children).toMatch(/Copied CSV with 2 rows/);

  fireEvent.press(screen.getByTestId('biz-calendar-download'));
  await waitFor(() => expect(RNFS.writeFile).toHaveBeenCalledTimes(1));
  const [path, written, encoding] = (RNFS.writeFile as jest.Mock).mock.calls[0] as [string, string, string];
  expect(path).toMatch(/social-calendar-2026-04-06\.csv$/);
  expect(encoding).toBe('utf8');
  expect(written.replace(/^\uFEFF/, '').startsWith(header)).toBe(true);
  expect(written).toContain('"Edited, ""quoted"" caption\nSecond line"');
  await waitFor(() => expect(screen.getByTestId('biz-calendar-message').props.children).toMatch(/Saved social-calendar-2026-04-06\.csv as UTF-8 CSV/));

  fireEvent.press(screen.getByTestId('biz-calendar-save'));
  await waitFor(() => expect(ragService.saveProjectNote).toHaveBeenCalledTimes(1));
  const saved = ragService.saveProjectNote.mock.calls[0][0];
  expect(saved.projectId).toBe('p1');
  expect(saved.name).toBe(CALENDAR_PROJECT_DOC_NAME);
  expect(saved.mode).toBe('replace');
  expect(saved.text.startsWith(header)).toBe(true);
  expect(saved.text).toContain('"Edited, ""quoted"" caption\nSecond line"');
  await waitFor(() => expect(screen.getByTestId('biz-calendar-message').props.children).toContain('Saved the CSV to this project'));
  expect(getBusinessProfile('p1').businessName).toBe('Example Advisory');
});

it('reviews the owner-entered results and reports bad dates plainly', async () => {
  seedProfile();
  const screen = await buildOneWeek();
  fireEvent.press(screen.getByTestId('biz-calendar-review'));
  expect(screen.getByTestId('biz-calendar-review-line-0').props.children).toMatch(/No results entered yet/);

  fireEvent.changeText(screen.getByTestId('biz-calendar-results-0'), '40 saves');
  fireEvent.changeText(screen.getByTestId('biz-calendar-results-1'), '12 saves');
  fireEvent.press(screen.getByTestId('biz-calendar-review'));
  expect(screen.getByTestId('biz-calendar-review-result')).toBeTruthy();
  expect(screen.getByText('After-campaign review (2 rows with results)')).toBeTruthy();
  expect(String(screen.getByTestId('biz-calendar-review-line-0').props.children)).toMatch(/your entered numbers were higher for/);
  const allLines = screen.getAllByTestId(/biz-calendar-review-line-/).map((line) => String(line.props.children)).join(' ');
  expect(allLines).toMatch(/test one variable at a time/);
  expect(allLines).toMatch(/not a forecast of reach or leads/);

  fireEvent.changeText(screen.getByTestId('biz-calendar-start'), 'not-a-date');
  fireEvent.press(screen.getByTestId('biz-calendar-generate'));
  expect(screen.getByTestId('biz-calendar-error').props.children).toMatch(/is not a real date in YYYY-MM-DD form/);
});
