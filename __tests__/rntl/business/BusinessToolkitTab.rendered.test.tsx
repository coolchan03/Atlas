/**
 * Business toolkit tab: repurpose, UTM builder, pipeline view, monthly snapshot, client templates and the
 * after-campaign review work from the saved Business Profile and entered numbers. Every output is text for
 * the person to copy; the test checks no send/post control exists and Clipboard receives the copy.
 */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { BusinessToolkitTab } from '../../../src/practice/BusinessToolkitTab';
import { EMPTY_BUSINESS_PROFILE, useBusinessProfiles } from '../../../src/business/businessProfile';
import { useLeads } from '../../../src/leads/leadStore';
import { usePractice } from '../../../src/practice/practiceStore';
import { useOutreach } from '../../../src/outreach/outreachStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { newClient } from '../../../src/practice/clients';
import type { Project } from '../../../src/types';

beforeEach(() => {
  const project = { id: 'p1', name: 'Example Advisory', kind: 'business', instructions: '', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' } as unknown as Project;
  useProjectStore.setState({ projects: [project] });
  useBusinessProfiles.setState({
    byProject: {
      p1: {
        ...EMPTY_BUSINESS_PROFILE, businessName: 'Example Advisory', serviceArea: 'Austin', website: 'https://exampleadvisory.example',
        services: ['monthly bookkeeping'], idealClients: ['small bakeries'], cannotClaim: 'We do not promise tax savings',
        pricingBoundaries: 'monthly fee agreed in writing', brandVoice: 'plain and warm', goals: ['book a short call'],
      },
    },
  });
  usePractice.setState({ clients: [], business: '', idealClient: '', letterTemplate: '', setupDone: [] });
  usePractice.getState().add(newClient('Rosa Cafe', { stage: 'proposal' }), 'p1');
  useOutreach.setState({ byProject: {} });
  useLeads.setState({
    byProject: {
      p1: [{
        id: 'l1', title: 'Need a bookkeeper for my bakery', url: 'https://reddit.com/r/x/l1', source: 'reddit', place: 'r/x',
        query: 'bookkeeping', foundAt: 1, retrievedAt: 1, accessScope: 'public-only',
        qualification: { query: 'bookkeeping', matchedTerms: ['bookkeeping'], score: 1, basis: 'query-match' }, status: 'new',
        queueStatus: 'qualified', owner: 'Sam', nextStep: 'Follow up', nextStepDue: '2026-12-30',
      }],
    },
    lastCheckedAt: {}, searchRuns: {},
  });
});

it('repurposes an approved post into variants and copies one, keeping the claim and source', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  render(<BusinessToolkitTab projectId="p1" />);
  fireEvent.changeText(screen.getByTestId('biz-toolkit-repurpose-source'), 'Our clients send receipts in one folder each week. Based on our approved page.');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-repurpose-claim-source'), 'our approved page');
  fireEvent.press(screen.getByTestId('biz-toolkit-repurpose-run'));
  expect(screen.getByTestId('biz-toolkit-repurpose-claim').props.children).toContain('(Source: our approved page)');
  expect(screen.getByTestId('biz-toolkit-variant-instagram')).toBeTruthy();
  expect(screen.getByTestId('biz-toolkit-variant-linkedin')).toBeTruthy();
  fireEvent.press(screen.getByTestId('biz-toolkit-repurpose-copy-instagram'));
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Our clients send receipts in one folder each week.'));
  expect(screen.getByText(/Review it and post it yourself/)).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('biz-toolkit-repurpose-source'), '   ');
  fireEvent.press(screen.getByTestId('biz-toolkit-repurpose-run'));
  expect(screen.getByTestId('biz-toolkit-repurpose-error').props.children).toContain('approved post');
  copy.mockRestore();
});

it('builds and copies a campaign link, and shows a clear error when a field is missing', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  render(<BusinessToolkitTab projectId="p1" />);
  fireEvent.changeText(screen.getByTestId('biz-toolkit-utm-url'), 'https://exampleadvisory.example/offer');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-utm-source'), 'Instagram');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-utm-medium'), 'Social');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-utm-campaign'), 'Spring Check-in');
  fireEvent.press(screen.getByTestId('biz-toolkit-utm-build'));
  const link = screen.getByTestId('biz-toolkit-utm-result').props.children;
  expect(link).toContain('utm_source=instagram');
  expect(link).toContain('utm_medium=social');
  expect(link).toContain('utm_campaign=spring-check-in');
  fireEvent.press(screen.getByTestId('biz-toolkit-utm-copy'));
  expect(copy).toHaveBeenCalledWith(link);
  fireEvent.changeText(screen.getByTestId('biz-toolkit-utm-medium'), '');
  fireEvent.press(screen.getByTestId('biz-toolkit-utm-build'));
  expect(screen.getByTestId('biz-toolkit-utm-error').props.children).toContain('medium');
  copy.mockRestore();
});

it('shows pipeline rows with owner, next step and due date from project records', () => {
  render(<BusinessToolkitTab projectId="p1" />);
  const clientId = usePractice.getState().getWorkspace('p1').clients[0].id;
  expect(screen.getByTestId(`biz-toolkit-pipeline-row-client-${clientId}`)).toBeTruthy();
  expect(screen.getByTestId('biz-toolkit-pipeline-row-lead-l1')).toBeTruthy();
  expect(screen.getByText('Next: Follow up (due 2026-12-30)')).toBeTruthy();
  expect(screen.getByText(/Proposal sent · last contact/)).toBeTruthy();
  expect(screen.queryByText(/owner Sam/)).toBeTruthy();
});

it('makes a monthly snapshot from entered numbers, leaves blanks, and rejects a bad month', () => {
  render(<BusinessToolkitTab projectId="p1" />);
  fireEvent.changeText(screen.getByTestId('biz-toolkit-snapshot-leads'), '10');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-snapshot-meetings'), '2');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-snapshot-signed'), '1');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-snapshot-revenue'), '500');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-snapshot-adSpend'), '50');
  fireEvent.press(screen.getByTestId('biz-toolkit-snapshot-build'));
  expect(screen.getByText(/revenue minus ad spend: 450\.00/)).toBeTruthy();
  expect(screen.getByText(/Not entered yet: postsPublished, replies, proposals/)).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('biz-toolkit-snapshot-month'), 'December');
  fireEvent.press(screen.getByTestId('biz-toolkit-snapshot-build'));
  expect(screen.getByTestId('biz-toolkit-snapshot-error').props.children).toContain('YYYY-MM');
});

it('fills a client template from the saved Business Profile and leaves unknowns in brackets', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  render(<BusinessToolkitTab projectId="p1" />);
  fireEvent.press(screen.getByTestId('biz-toolkit-template-onboarding'));
  fireEvent.changeText(screen.getByTestId('biz-toolkit-template-client'), 'Rosa Cafe');
  fireEvent.press(screen.getByTestId('biz-toolkit-template-run'));
  const output = screen.getByTestId('biz-toolkit-template-output').props.value;
  expect(output).toContain('# Onboarding — Rosa Cafe');
  expect(output).toContain('Example Advisory');
  expect(output).toContain('monthly bookkeeping');
  expect(output).toContain('Do not claim: We do not promise tax savings');
  expect(output).toContain('[start date]');
  fireEvent.press(screen.getByTestId('biz-toolkit-template-copy'));
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Rosa Cafe'));
  copy.mockRestore();
});

it('adds scheduled slots with entered numbers and reviews the campaign without promising reach', () => {
  render(<BusinessToolkitTab projectId="p1" />);
  fireEvent.press(screen.getByTestId('biz-toolkit-review-run'));
  expect(screen.getByTestId('biz-toolkit-review-error').props.children).toContain('Add at least one scheduled slot');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-review-leads'), '2');
  fireEvent.press(screen.getByTestId('biz-toolkit-review-add'));
  fireEvent.changeText(screen.getByTestId('biz-toolkit-review-format'), 'Carousel');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-review-localTime'), '12:00 PM');
  fireEvent.changeText(screen.getByTestId('biz-toolkit-review-leads'), '5');
  fireEvent.press(screen.getByTestId('biz-toolkit-review-add'));
  expect(screen.getByText(/Slot 2: instagram Carousel at 12:00 PM · 5 leads/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('biz-toolkit-review-run'));
  expect(screen.getByText(/Strongest by leads: instagram Carousel at 12:00 PM/)).toBeTruthy();
  expect(screen.getByText(/Repeat this day, time and format/)).toBeTruthy();
  expect(screen.getByText(/not promises of reach, leads or sales/)).toBeTruthy();
});

it('offers no send or publish action anywhere in the toolkit', () => {
  render(<BusinessToolkitTab projectId="p1" />);
  expect(screen.queryByText(/^(Send|Post|Publish|Submit)$/i)).toBeNull();
  expect(screen.getByText(/nothing is posted or sent/i)).toBeTruthy();
});
