/**
 * Editable Business Profile for a Business project: identity, ideal clients, offers and claims,
 * brand voice, platforms and goals, and lead rules. The saved profile is used automatically by
 * project chats, quick starts and the business tools.
 */
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import {
  EMPTY_BUSINESS_PROFILE, getBusinessProfile, joinProfileList, sanitizeBusinessProfile,
  splitProfileList, useBusinessProfile, useBusinessProfiles, type BusinessProfile, isTimeZone, type ProfileFieldKey } from '../business/businessProfile';

type FieldKey = ProfileFieldKey;
interface FieldDef { key: FieldKey; label: string; placeholder: string; list?: boolean; multiline?: boolean }
interface FieldGroup { title: string; hint: string; fields: FieldDef[] }

const GROUPS: FieldGroup[] = [
  {
    title: 'Business and services', hint: 'Approved facts only. These appear in project chats and quick starts.',
    fields: [
      { key: 'businessName', label: 'Business name', placeholder: 'Your business name' },
      { key: 'serviceArea', label: 'Service area', placeholder: 'City, region or remote' },
      { key: 'website', label: 'Website', placeholder: 'https://example.com' },
      { key: 'services', label: 'Approved services', placeholder: 'One service per line', list: true, multiline: true },
    ],
  },
  {
    title: 'Ideal clients and fit', hint: 'Who to look for, what they need, and who to leave out.',
    fields: [
      { key: 'idealClients', label: 'Ideal client segments', placeholder: 'One segment per line', list: true, multiline: true },
      { key: 'clientNeeds', label: 'Client needs', placeholder: 'One need per line', list: true, multiline: true },
      { key: 'buyingSignals', label: 'Buying signals', placeholder: 'One signal per line', list: true, multiline: true },
      { key: 'exclusions', label: 'Exclusions (do not target)', placeholder: 'One exclusion per line', list: true, multiline: true },
      { key: 'disqualifiers', label: 'Disqualifiers', placeholder: 'One disqualifier per line', list: true, multiline: true },
    ],
  },
  {
    title: 'Offers, pricing and claims', hint: 'Boundaries stop the assistant from inventing prices or promises.',
    fields: [
      { key: 'offers', label: 'Offers', placeholder: 'One offer per line', list: true, multiline: true },
      { key: 'pricingBoundaries', label: 'Pricing boundaries', placeholder: 'What can be said about price, and what must not', multiline: true },
      { key: 'capacity', label: 'Capacity', placeholder: 'How many clients or projects you can take' },
      { key: 'canClaim', label: 'Claims the business can make', placeholder: 'Only claims you can support with evidence', multiline: true },
      { key: 'cannotClaim', label: 'Claims the business cannot make', placeholder: 'Never promise these', multiline: true },
    ],
  },
  {
    title: 'Brand voice and copy', hint: 'Used for posts, outreach drafts and captions.',
    fields: [
      { key: 'brandVoice', label: 'Brand voice', placeholder: 'Plain, practical, no hype', multiline: true },
      { key: 'tone', label: 'Tone', placeholder: 'Warm and direct' },
      { key: 'readingLevel', label: 'Reading level', placeholder: 'Grade 8 / plain English' },
      { key: 'vocabulary', label: 'Vocabulary to use or avoid', placeholder: 'Say "clients", avoid "ninjas"' },
      { key: 'visualDirection', label: 'Visual direction', placeholder: 'Real photos, navy and sand, clear text' },
      { key: 'approvedCopy', label: 'Examples of approved copy', placeholder: 'One example per line', list: true, multiline: true },
    ],
  },
  {
    title: 'Platforms, goals and analytics', hint: 'Defaults for social calendars. Account analytics take priority over benchmarks.',
    fields: [
      { key: 'platforms', label: 'Platforms / accounts', placeholder: 'One platform per line, for example LinkedIn', list: true, multiline: true },
      { key: 'goals', label: 'Goals', placeholder: 'One measurable goal per line', list: true, multiline: true },
      { key: 'timezone', label: 'Time zone', placeholder: 'America/Chicago' },
      { key: 'postingCapacity', label: 'Posting capacity', placeholder: '3 posts a week on LinkedIn' },
      { key: 'analyticsNotes', label: 'Account analytics you provided', placeholder: 'Best posts, dates, numbers you already have', multiline: true },
    ],
  },
  {
    title: 'Leads, contact rules and approvals', hint: 'Rules for finding and contacting prospects. External actions need explicit approval.',
    fields: [
      { key: 'leadSources', label: 'Permitted lead sources', placeholder: 'One source per line', list: true, multiline: true },
      { key: 'contactRules', label: 'Contact rules', placeholder: 'How and when a prospect may be contacted', multiline: true },
      { key: 'approvalActions', label: 'Actions that need explicit approval', placeholder: 'One action per line, for example sending outreach', list: true, multiline: true },
    ],
  },
];

type ProfileText = Record<FieldKey, string>;

function toText(profile: BusinessProfile): ProfileText {
  const out = {} as ProfileText;
  for (const key of Object.keys(EMPTY_BUSINESS_PROFILE) as FieldKey[]) {
    const value = profile[key];
    out[key] = Array.isArray(value) ? joinProfileList(value) : value;
  }
  return out;
}

function fromText(text: ProfileText): BusinessProfile {
  const out: Record<string, string | string[]> = {};
  for (const key of Object.keys(EMPTY_BUSINESS_PROFILE) as FieldKey[]) {
    const value = text[key] ?? '';
    out[key] = Array.isArray(EMPTY_BUSINESS_PROFILE[key]) ? splitProfileList(value) : value;
  }
  return sanitizeBusinessProfile(out as Partial<BusinessProfile>);
}

const ProfileField: React.FC<{
  field: FieldDef; value: string; styles: ReturnType<typeof makeStyles>;
  onChange: (key: FieldKey, text: string) => void; onBlur: (field: FieldDef) => void;
}> = ({ field, value, styles, onChange, onBlur }) => (
  <View style={styles.field}>
    <Text style={styles.label}>{field.label}</Text>
    <TextInput
      value={value}
      onChangeText={(text) => onChange(field.key, text)}
      onBlur={() => onBlur(field)}
      placeholder={field.placeholder}
      placeholderTextColor={styles.placeholder.color}
      multiline={!!(field.multiline || field.list)}
      style={[styles.input, (field.multiline || field.list) && styles.multi]}
      accessibilityLabel={field.label}
      testID={`biz-profile-${field.key}`}
    />
    {field.list ? <Text style={styles.hint}>One item per line. Commas also split items.</Text> : null}
  </View>
);

const BusinessProfileForm: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(makeStyles);
  const saved = useBusinessProfile(projectId);
  const [draft, setDraft] = useState<ProfileText>(() => toText(getBusinessProfile(projectId)));
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const change = (key: FieldKey, text: string) => {
    setDraft((prev) => ({ ...prev, [key]: text }));
    setStatus(null);
  };

  const persist = (nextDraft: ProfileText, note: string) => {
    if (!projectId) { setError('Open a Business project to save its Business Profile.'); return; }
    try {
      useBusinessProfiles.getState().saveProfile(projectId, fromText(nextDraft));
      setError(null);
      setStatus(note);
      return fromText(nextDraft);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the Business Profile.');
      return null;
    }
  };

  const blurField = (field: FieldDef) => {
    if (!projectId) return;
    const nextDraft = field.list
      ? { ...draft, [field.key]: joinProfileList(splitProfileList(draft[field.key])) }
      : draft;
    if (field.list) setDraft(nextDraft);
    persist(nextDraft, 'Saved.');
  };

  const saveAll = () => {
    const savedProfile = persist(draft, 'Profile saved. Project chats and quick starts use it automatically.');
    if (savedProfile) setDraft(toText(savedProfile));
  };

  return (
    <View style={styles.box} testID="biz-profile">
      <Text style={styles.intro}>
        {saved.businessName ? `Saved profile for ${saved.businessName}.` : 'No Business Profile saved yet.'} {profileProgress(saved)}{saved.timezone && !isTimeZone(saved.timezone) ? ` The time zone "${saved.timezone}" is not one this device knows. Use a name such as America/New_York.` : ''} This profile is the source of truth for project chats, quick starts, social calendars and lead searches. Ask only for missing or conflicting facts; never invent history, outcomes, pricing, credentials, statistics, testimonials or claims.
      </Text>
      {!projectId ? <Text style={styles.meta} testID="biz-profile-no-project">Open this tab from a Business project to edit its saved Business Profile.</Text> : null}
      {projectId ? (
        <>
          {GROUPS.map((group) => (
            <View key={group.title} style={styles.group}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              <Text style={styles.meta}>{group.hint}</Text>
              {group.fields.map((field) => (
                <ProfileField key={field.key} field={field} value={draft[field.key]} styles={styles} onChange={change} onBlur={blurField} />
              ))}
            </View>
          ))}
          <Button title="Save profile" onPress={saveAll} testID="biz-profile-save" />
          <Text style={styles.meta}>Leaving a field also saves it.</Text>
          {status ? <Text style={styles.ok} testID="biz-profile-status">{status}</Text> : null}
        </>
      ) : null}
      {error ? <Text style={styles.error} testID="biz-profile-error">{error}</Text> : null}
    </View>
  );
};

/** How much is filled in, and when it last changed. Partial is fine; nothing is blocked. */
export function profileProgress(saved: object & { updatedAt?: number }): string {
  const fields = GROUPS.flatMap((g) => g.fields);
  const filled = fields.filter((f) => { const v = (saved as Record<string, unknown>)[f.key]; return Array.isArray(v) ? v.length : v; }).length;
  return `${filled} of ${fields.length} details filled in${saved.updatedAt ? `, last updated ${new Date(saved.updatedAt).toLocaleDateString()}` : ''}.`;
}

/** The editable Business Profile form; keyed by project so switching projects starts clean. */
export const BusinessProfileTab: React.FC<{ projectId?: string }> = ({ projectId }) => (
  <BusinessProfileForm key={projectId ?? 'none'} projectId={projectId} />
);

const makeStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  intro: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  hint: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted },
  placeholder: { color: colors.textMuted },
  group: { gap: SPACING.xs, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: colors.border },
  groupTitle: { ...TYPOGRAPHY.h3, color: colors.text },
  field: { gap: 2 },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.xs },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, backgroundColor: colors.surface },
  multi: { minHeight: 76, textAlignVertical: 'top' as const },
  ok: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});
