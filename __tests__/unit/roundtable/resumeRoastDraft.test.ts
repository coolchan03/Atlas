import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearResumeRoastDraft, loadResumeRoastDraft, parseResumeRoastDraft, RESUME_ROAST_DRAFT_KEY, saveResumeRoastDraft,
} from '../../../src/roundtable/resumeRoastDraft';
import { emptyResumeRoastIntake } from '../../../src/roundtable/resumeRoast';

describe('Resume Roast draft persistence (F16)', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('saves, restores and clears the intake draft', async () => {
    const draft = {
      ...emptyResumeRoastIntake(), resumeId: 'r1', posting: 'Data Analyst at Lakeside Health', industry: 'Healthcare', pay: 'At least 62,000',
      useProfile: true, laborMarket: [{ source: 'Bureau of Labor Statistics', url: 'https://www.bls.gov/ooh/', date: '2026-12-01', credibility: 'official' as const, note: 'Outlook' }],
    };
    await saveResumeRoastDraft(draft);
    expect(await loadResumeRoastDraft()).toEqual(draft);
    await clearResumeRoastDraft();
    expect(await loadResumeRoastDraft()).toBeNull();
  });

  it('never trusts malformed or wrong-shaped stored data', () => {
    expect(parseResumeRoastDraft(null)).toBeNull();
    expect(parseResumeRoastDraft('text')).toBeNull();
    const parsed = parseResumeRoastDraft({
      posting: 42, industry: 7, pay: 'At least 62,000', useProfile: 'yes', resumeId: 'r1',
      laborMarket: [{ source: 'BLS', url: 'https://bls.gov', date: '2026-12-01', credibility: 'invented', note: 'n' }, 'bad', null],
    });
    expect(parsed).toMatchObject({ posting: '', industry: '', pay: 'At least 62,000', useProfile: false, resumeId: 'r1' });
    expect(parsed?.laborMarket).toEqual([{ source: 'BLS', url: 'https://bls.gov', date: '2026-12-01', credibility: 'unknown', note: 'n' }]);
  });

  it('returns null when stored JSON is corrupt', async () => {
    await AsyncStorage.setItem(RESUME_ROAST_DRAFT_KEY, '{broken');
    expect(await loadResumeRoastDraft()).toBeNull();
  });
});
