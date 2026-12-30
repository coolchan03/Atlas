/**
 * Small-business toolkit pure logic: content repurposing with claim/source kept, UTM link building,
 * monthly snapshot with blanks instead of guesses, client templates from the saved profile, and the
 * after-campaign review that never promises reach or leads.
 */
import { EMPTY_BUSINESS_PROFILE, type BusinessProfile } from '../../../src/business/businessProfile';
import { REPURPOSE_PLATFORMS, hashtagsFor, repurposeContent, sourceClaimLine } from '../../../src/business/repurpose';
import { buildMonthlySnapshot, buildUtmUrl, normalizeUtmValue } from '../../../src/business/utmBuilder';
import { CLIENT_TEMPLATES, renderClientTemplate } from '../../../src/business/clientTemplates';
import { reviewCampaign } from '../../../src/business/campaignReview';

const profile = (patch: Partial<BusinessProfile> = {}): BusinessProfile => ({
  ...EMPTY_BUSINESS_PROFILE,
  businessName: 'Example Advisory',
  serviceArea: 'Austin',
  website: 'https://exampleadvisory.example',
  services: ['monthly bookkeeping', 'cash-flow check-ins'],
  idealClients: ['small bakeries'],
  canClaim: 'We give plain answers and show our working.',
  cannotClaim: 'We do not promise tax savings or audit results',
  exclusions: ['enterprise audit firms'],
  pricingBoundaries: 'monthly fee agreed in writing before work starts',
  goals: ['book a short call'],
  ...patch,
});

describe('content repurposing', () => {
  const source = 'Bookkeeping does not have to be a monthly panic. Our clients send receipts in one folder each week. Based on our own service description.';
  const claim = 'Our clients send receipts in one folder each week.';

  it('builds distinct variants for each platform and keeps the claim and source in every one', () => {
    const result = repurposeContent({ source, claim, claimSource: 'our approved service page', profile: profile() });
    expect(result.variants.map((v) => v.platform)).toEqual(REPURPOSE_PLATFORMS.map((p) => p.id));
    for (const variant of result.variants) {
      expect(variant.sourceOrClaim).toBe('Our clients send receipts in one folder each week. (Source: our approved service page)');
      expect(variant.notes.length).toBeGreaterThan(0);
    }
    const texts = result.variants.map((v) => v.text);
    expect(new Set(texts).size).toBe(texts.length);
    expect(result.variants.find((v) => v.platform === 'instagram')?.text).toMatch(/#bookkeeping/i);
    expect(result.variants.find((v) => v.platform === 'instagram')?.text).toContain(result.sourceOrClaim);
    expect(result.variants.find((v) => v.platform === 'tiktok')?.text).toContain('Hook (first 2 seconds');
    expect(result.variants.find((v) => v.platform === 'email')?.text).toMatch(/^Subject:/);
    expect(result.variants.find((v) => v.platform === 'x')?.text.length).toBeLessThanOrEqual(280);
    expect(result.boundary).toContain('Nothing was posted');
  });

  it('keeps the source line and never adds numbers or claims that are not in the post', () => {
    const result = repurposeContent({ source, claim, profile: profile() });
    for (const variant of result.variants) {
      expect(variant.sourceOrClaim).toContain(claim);
      expect(variant.text).not.toMatch(/\d+%|\$\d/);
    }
    expect(result.variants.find((v) => v.platform === 'facebook')?.text).toContain('book a short call');
  });

  it('limits platforms, derives hashtags from the post, and rejects an empty post', () => {
    const result = repurposeContent({ source, platforms: ['linkedin', 'x'], keywords: ['#Bookkeeping', 'Austin'] });
    expect(result.variants.map((v) => v.platform)).toEqual(['linkedin', 'x']);
    expect(result.variants[0].hashtags).toEqual(expect.arrayContaining(['Bookkeeping', 'Austin']));
    expect(hashtagsFor('the and for bookkeeping bookkeeping Austin')).toEqual(['bookkeeping', 'austin']);
    expect(() => repurposeContent({ source: '   ' })).toThrow(/approved post/);
    expect(sourceClaimLine({ source: 'First sentence. Second sentence.', claim: '', claimSource: '' }))
      .toBe('First sentence. (Source: approved post)');
  });
});

describe('campaign links and monthly snapshot', () => {
  it('builds a UTM link, keeps existing query text and replaces old UTM fields', () => {
    const result = buildUtmUrl({
      baseUrl: 'https://exampleadvisory.example/offer?ref=flyer&utm_source=old', source: 'Instagram Post', medium: 'Social Media',
      campaign: 'Spring Check-in', content: 'Carousel A',
    });
    expect(result.url).toContain('ref=flyer');
    expect(result.url).toContain('utm_source=instagram-post');
    expect(result.url).toContain('utm_medium=social-media');
    expect(result.url).toContain('utm_campaign=spring-check-in');
    expect(result.url).toContain('utm_content=carousel-a');
    expect(result.url).not.toContain('utm_source=old');
    expect(result.params).toEqual({
      utm_source: 'instagram-post', utm_medium: 'social-media', utm_campaign: 'spring-check-in', utm_content: 'carousel-a',
    });
    expect(normalizeUtmValue('  My__Campaign -- 1 ')).toBe('my__campaign-1');
  });

  it('rejects a bad address or missing required fields', () => {
    expect(() => buildUtmUrl({ baseUrl: 'not-a-url', source: 'a', medium: 'b', campaign: 'c' })).toThrow(/full web address/);
    expect(() => buildUtmUrl({ baseUrl: 'ftp://example.com', source: 'a', medium: 'b', campaign: 'c' })).toThrow(/https/);
    expect(() => buildUtmUrl({ baseUrl: 'https://example.com', source: '', medium: 'social', campaign: 'x' })).toThrow(/Missing campaign field: source/);
    expect(() => buildUtmUrl({ baseUrl: 'https://example.com', source: 'ig', medium: '', campaign: '' })).toThrow(/medium, campaign/);
  });

  it('makes a monthly snapshot from entered numbers, leaving missing fields blank', () => {
    const snap = buildMonthlySnapshot({
      month: '2026-12', postsPublished: 8, leads: 20, replies: 6, meetings: 5, proposals: 3, signedWork: 2, revenueCents: 240000,
    });
    expect(snap.activity).toMatchObject({ postsPublished: 8, leads: 20, meetings: 5 });
    expect(snap.outcomes.revenueMinusAdSpendCents).toBeNull();
    expect(snap.rates).toEqual({ leadToMeeting: 0.25, meetingToSigned: 0.4 });
    expect(snap.missing).toContain('adSpendCents');
    expect(snap.lines.join(' ')).toContain('revenue minus ad spend: not entered');
    const empty = buildMonthlySnapshot({ month: '2026-12' });
    expect(empty.rates).toEqual({ leadToMeeting: null, meetingToSigned: null });
    expect(empty.lines.join(' ')).toContain('not estimated');
    const withSpend = buildMonthlySnapshot({ month: '2026-12', revenueCents: 100000, adSpendCents: 25000 });
    expect(withSpend.outcomes.revenueMinusAdSpendCents).toBe(75000);
    expect(() => buildMonthlySnapshot({ month: 'December' })).toThrow(/YYYY-MM/);
  });
});

describe('client templates', () => {
  it('fills saved profile facts and leaves unknown details in brackets', () => {
    for (const template of CLIENT_TEMPLATES) {
      const text = renderClientTemplate({ kind: template.id, clientName: 'Rosa Cafe', date: '2026-12-29', profile: profile() });
      expect(text).toContain('Rosa Cafe');
      expect(text).toContain('Example Advisory');
      expect(text).toContain('monthly bookkeeping');
      expect(text).toContain('Do not claim: We do not promise tax savings or audit results');
      expect(text).not.toMatch(/\$\d/);
    }
    const proposal = renderClientTemplate({ kind: 'proposal', clientName: 'Rosa Cafe', profile: profile() });
    expect(proposal).toContain('monthly fee agreed in writing before work starts');
    expect(proposal).toContain('We give plain answers and show our working.');
    expect(proposal).toContain('Prepared by: Example Advisory (https://exampleadvisory.example)');
    expect(renderClientTemplate({ kind: 'discovery_call', profile: profile() })).toContain('[Client name]');
    expect(renderClientTemplate({ kind: 'onboarding', profile: EMPTY_BUSINESS_PROFILE })).toContain('[Your business name]');
    expect(renderClientTemplate({ kind: 'onboarding', profile: EMPTY_BUSINESS_PROFILE })).toContain('[Agree pricing and payment terms before sending]');
    expect(renderClientTemplate({ kind: 'client_check_in', clientName: 'Rosa Cafe', profile: profile() })).toContain('Hello Rosa Cafe');
  });
});

describe('after-campaign review', () => {
  const rows = [
    { platform: 'instagram', format: 'Reel', localTime: '7:00 AM' },
    { platform: 'instagram', format: 'Carousel', localTime: '12:00 PM' },
    { platform: 'linkedin', format: 'Text insight', localTime: '8:00 AM' },
  ];

  it('compares entered numbers with the scheduled slot and suggests controlled tests', () => {
    const review = reviewCampaign({
      rows,
      metrics: [
        { platform: 'Instagram', format: 'Reel', localTime: '7:00 AM', leads: 5, reach: 900 },
        { platform: 'instagram', format: 'Carousel', localTime: '12:00 PM', leads: 1, reach: 400 },
      ],
    });
    expect(review.comparedBy).toBe('leads');
    expect(review.rows.map((r) => r.status)).toEqual(['has-results', 'has-results', 'no-results']);
    expect(review.rows[0].adjustment).toContain('Repeat this day, time and format');
    expect(review.rows[0].reason).toContain('Highest leads');
    expect(review.rows[1].adjustment).toContain('Test another time or format');
    expect(review.rows[2].adjustment).toContain('No results entered yet');
    expect(review.summary.join(' ')).toContain('Strongest by leads: instagram Reel at 7:00 AM');
    expect(review.disclaimer).toContain('not promises of reach, leads or sales');
  });

  it('reports when numbers are not enough to compare and respects another measure', () => {
    const same = reviewCampaign({
      rows: rows.slice(0, 2),
      metrics: [
        { platform: 'instagram', format: 'Reel', localTime: '7:00 AM', leads: 2, engagement: 10 },
        { platform: 'instagram', format: 'Carousel', localTime: '12:00 PM', leads: 2, engagement: 50 },
      ],
      comparedBy: 'engagement',
    });
    expect(same.comparedBy).toBe('engagement');
    expect(same.rows[1].adjustment).toContain('Repeat this day, time and format');
    expect(same.summary.join(' ')).toContain('Strongest by engagement');
    const none = reviewCampaign({ rows, metrics: [] });
    expect(none.summary.join(' ')).toContain('Not enough entered numbers');
    expect(none.rows.every((r) => r.status === 'no-results')).toBe(true);
  });
});
