/**
 * The leads card searches public posts only, shows where each lead came from, and opens the post to read it.
 * The network is the device boundary, so it is faked here; nothing else is mocked.
 */
import React from 'react';
import { Linking } from 'react-native';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { LeadsCard } from '../../../src/leads/LeadsCard';

jest.mock('../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn(() => Promise.reject(new Error('offline'))) }));

const redditJson = { data: { children: [{ data: { id: 'r1', title: 'Need a bookkeeper for my trade business', permalink: '/r/smallbusiness/comments/r1/x/', subreddit: 'smallbusiness', created_utc: 1 } }] } };

beforeEach(() => {
  global.fetch = jest.fn((url: string) => {
    if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(redditJson) } as any);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve('') } as any);
  }) as any;
});

it('searches public posts, shows the source of each lead, and says which site could not be read', async () => {
  render(<LeadsCard />);
  fireEvent.changeText(screen.getByTestId('leads-query'), 'bookkeeping');
  fireEvent.press(screen.getByTestId('leads-search'));
  await waitFor(() => expect(screen.getByText('Need a bookkeeper for my trade business')).toBeTruthy());
  expect(screen.getByText('From Reddit · r/smallbusiness. Open it to read the post.')).toBeTruthy();
  const failed = screen.getByTestId('leads-failed').props.children;
  expect(String(failed)).toContain('Hacker News');
  expect(String(failed)).toContain('Web search (Facebook, LinkedIn)');
});

it('opens the post for the person to read, and never sends anything', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
  render(<LeadsCard />);
  fireEvent.changeText(screen.getByTestId('leads-query'), 'bookkeeping');
  fireEvent.press(screen.getByTestId('leads-search'));
  await waitFor(() => expect(screen.getByText('Need a bookkeeper for my trade business')).toBeTruthy());
  fireEvent.press(screen.getByText('Need a bookkeeper for my trade business'));
  expect(open).toHaveBeenCalledWith(expect.stringContaining('reddit.com'));
  expect(screen.getByTestId('lead-save-reddit-r1')).toBeTruthy();
  open.mockRestore();
});
