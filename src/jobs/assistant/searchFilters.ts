/**
 * Editable saved-search filters and a plain-language parser (audit handoff Part 2, section 1).
 *
 * The parser turns a request such as the Alex example into ordinary fields. The person can edit every field
 * afterwards. It never hides an unknown: `unknownFilterDetails` lists limits that were not stated.
 */
import {
  EMPLOYER_SIZES, FILTER_FIELDS, FILTER_LABELS, SENIORITY_LEVELS, WORK_ARRANGEMENTS,
  type EmployerSize, type FilterField, type FilterUnknown, type SavedSearchFilters, type SavedSearchPatch,
  type SeniorityLevel, type WorkArrangement,
} from './searchTypes';

export const US_STATES: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT',
  Delaware: 'DE', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA',
  Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI',
  Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC',
  'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI',
  'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT',
  Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
  'District of Columbia': 'DC',
};

const STATE_CODES = new Set(Object.values(US_STATES));
const STATE_NAMES_BY_LENGTH = Object.keys(US_STATES).sort((a, b) => b.length - a.length);
const CITY_STATES: Record<string, string> = {
  Houston: 'TX', Jackson: 'MS', Brandon: 'MS', Dallas: 'TX', Austin: 'TX', Atlanta: 'GA', Chicago: 'IL',
  'New York': 'NY', Boston: 'MA', Seattle: 'WA', Denver: 'CO', Phoenix: 'AZ', Miami: 'FL', Nashville: 'TN',
  Birmingham: 'AL', Memphis: 'TN', 'New Orleans': 'LA', Charlotte: 'NC', Raleigh: 'NC', Richmond: 'VA',
};

/** The supplied Alex search request (Part 2, section 1). Kept verbatim so it can be re-parsed. */
export const ALEX_SAVED_SEARCH_REQUEST =
  'Prioritize remote or Jackson/Brandon, Mississippi roles at smaller employers, with Houston hybrid as a separate option. '
  + 'Include Assistant Controller, Internal Auditor, Financial Reporting Accountant and Credit Analyst. '
  + 'Favor duties involving statements, controls, audit findings and loan analysis. '
  + 'Prefer direct employer applications. Keep these settings editable for each search.';

const clean = (value: string): string => value.replace(/\s+/g, ' ').trim();
const uniq = (items: string[]): string[] => Array.from(new Set(items.map(clean).filter(Boolean)));

const SMALL_WORDS = new Set(['of', 'and', 'the', 'in', 'for', 'at', 'to', 'a', 'an', 'on']);
function tidyTitle(value: string): string {
  return clean(value)
    .replace(/^(?:the|a|an|roles?\s+(?:like|such as|including)?|positions?\s+(?:like|such as|including)?|titles?\s+(?:like|such as|including)?)\s+/i, '')
    .replace(/[.,;:]+$/, '')
    .split(' ')
    .map((word, index) => {
      if (word.length <= 1 || /[A-Z]/.test(word.slice(1)) || word === word.toUpperCase() && word.length <= 4) return word;
      if (index > 0 && SMALL_WORDS.has(word.toLowerCase())) return word.toLowerCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .trim();
}

function splitList(value: string): string[] {
  return value
    .split(/\s*(?:,|;|\band\b|\bor\b)\s*/i)
    .map((item) => clean(item).replace(/^[-*•]\s*/, '').replace(/[.]+$/, ''))
    .filter(Boolean);
}

function findStates(text: string): Array<{ code: string; index: number; length: number }> {
  const found: Array<{ code: string; index: number; length: number }> = [];
  const lower = text.toLowerCase();
  for (const name of STATE_NAMES_BY_LENGTH) {
    const needle = name.toLowerCase();
    let from = 0;
    for (;;) {
      const at = lower.indexOf(needle, from);
      if (at < 0) break;
      const before = at > 0 ? lower[at - 1] : ' ';
      const after = at + needle.length < lower.length ? lower[at + needle.length] : ' ';
      if (!/[a-z]/.test(before) && !/[a-z]/.test(after)) found.push({ code: US_STATES[name], index: at, length: needle.length });
      from = at + needle.length;
    }
  }
  // Two-letter codes count only after a comma or as a standalone all-caps token ("Jackson, MS").
  const codePattern = /(?:,\s*|\b)([A-Z]{2})\b/g;
  let match: RegExpExecArray | null;
  while ((match = codePattern.exec(text)) !== null) {
    if (!STATE_CODES.has(match[1])) continue;
    const at = match.index + match[0].lastIndexOf(match[1]);
    if (found.some((item) => Math.abs(item.index - at) < 2)) continue;
    found.push({ code: match[1], index: at, length: 2 });
  }
  return found.sort((a, b) => a.index - b.index);
}

function parseLocations(text: string): { locations: string[]; stateCodes: string[] } {
  const locations: string[] = [];
  const stateCodes: string[] = [];
  for (const state of findStates(text)) {
    stateCodes.push(state.code);
    const prefix = text.slice(Math.max(0, state.index - 70), state.index);
    const city = /([A-Z][A-Za-z.'’-]+(?:\s*\/\s*[A-Z][A-Za-z.'’-]+)*)\s*,?\s*$/.exec(prefix);
    if (!city) continue;
    const raw = city[1];
    // "Mississippi" inside a sentence with no city list leaves a lowercase word or nothing behind.
    for (const part of raw.split('/').map((item) => clean(item)).filter(Boolean)) {
      if (part.split(' ').length > 3) continue;
      locations.push(`${part}, ${state.code}`);
    }
  }
  return { locations: uniq(locations), stateCodes: uniq(stateCodes) };
}

function parseHybridLocations(text: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\b([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][A-Za-z.'’-]+){0,2})\s+hybrid\b/g,
    /\bhybrid\s+(?:in|near|at)\s+([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][A-Za-z.'’-]+){0,2}(?:,\s*[A-Z]{2})?)/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const place = clean(match[1]).replace(/[,.]$/, '');
      if (!place) continue;
      const stateMatch = /^(.*),\s*([A-Z]{2})$/.exec(place);
      if (stateMatch) out.push(`${clean(stateMatch[1])}, ${stateMatch[2]}`);
      else if (CITY_STATES[place]) out.push(`${place}, ${CITY_STATES[place]}`);
      else out.push(place);
    }
  }
  return uniq(out);
}

function parseMoney(text: string): { amount?: number; currency?: string } {
  const withDollar = /\$\s*([\d,]+(?:\.\d+)?)\s*(k|thousand)?/i.exec(text);
  const words = /(?:minimum|min|at least|no less than|starting|base|salary|pay)\s*(?:pay|salary)?\s*(?:of|is|:)?\s*([\d,]{4,})(k)?\b/i.exec(text);
  const hit = withDollar ?? words;
  if (!hit) return {};
  const numeric = Number(hit[1].replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return {};
  const isThousands = !!hit[2] || numeric < 1000;
  return { amount: isThousands ? numeric * 1000 : numeric, currency: withDollar ? 'USD' : undefined };
}

function parseExclusions(text: string): string[] {
  const out: string[] = [];
  const pattern = /\b(?:exclude|excluding|avoid|without|no)\s+([^.;\n]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[1].trim();
    if (/^(?:more|less|later|newer|older|longer|fewer|minimum|maximum|further)\b/i.test(raw)) continue;
    if (/^\d/.test(raw)) continue;
    for (const item of splitList(raw)) {
      const value = item.toLowerCase();
      if (value.length >= 2 && value.length <= 40) out.push(value);
    }
  }
  return uniq(out);
}

function extractTitles(text: string): string[] {
  const match = /\binclude\s*:?\s*([^.;\n]+)/i.exec(text)
    ?? /\b(?:titles?|roles?|positions?)\s*:\s*([^.;\n]+)/i.exec(text)
    ?? /\b(?:titles?|positions?)\s+(?:like|such as|including)\s+([^.;\n]+)/i.exec(text)
    ?? /\b(?:find|search for|looking for)\s+([^.;\n]+)/i.exec(text);
  if (!match) return [];
  return uniq(splitList(match[1]).map(tidyTitle).filter((item) => item.length >= 2));
}

function extractResponsibilities(text: string): string[] {
  const match = /\b(?:favor\s+)?(?:duties|responsibilities)\s*(?:involving|including|like|such as|with|of|:)?\s*([^.;\n]+)/i.exec(text);
  if (!match) return [];
  return uniq(splitList(match[1]).map((item) => item.toLowerCase()));
}

const ARRANGEMENT_PATTERNS: Array<[WorkArrangement, RegExp]> = [
  ['remote', /\bremote\b/i],
  ['hybrid', /\bhybrid\b/i],
  ['onsite', /\b(?:on-?site|in[- ]office|in person)\b/i],
];

function extractArrangements(text: string): WorkArrangement[] {
  return ARRANGEMENT_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([value]) => value);
}

function extractCommuting(text: string): { commutingDistanceMiles?: number; commutingLocations: string[] } {
  const distance = /(\d{1,3})\s*(?:miles?|mi)\b/i.exec(text) ?? /(?:within|up to|max(?:imum)?)\s+(\d{1,3})\b/i.exec(text);
  const place = /\b(?:commut\w*|within \d+ (?:miles?|mi))\s+(?:of|from|to)\s+([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][A-Za-z.'’-]+)?(?:,\s*[A-Z]{2})?)/.exec(text);
  return {
    ...(distance ? { commutingDistanceMiles: Number(distance[1]) } : {}),
    commutingLocations: place ? uniq([place[1].replace(/[,.]$/, '')]) : [],
  };
}

const SENIORITY_PATTERNS: Array<[SeniorityLevel, RegExp]> = [
  ['entry', /\b(?:entry[- ]level|junior)\b/],
  ['mid', /\bmid[- ]level\b/],
  ['senior', /\b(?:senior[- ]level|senior\s+(?:roles?|positions?))\b/],
  ['lead', /\b(?:lead\s+(?:roles?|positions?)|lead[- ]level)\b/],
  ['executive', /\b(?:executive[- ]level|director[- ]level)\b/],
];

function extractSeniority(text: string): SeniorityLevel[] {
  const lower = text.toLowerCase();
  return SENIORITY_PATTERNS.filter(([, pattern]) => pattern.test(lower)).map(([level]) => level);
}

const EMPLOYER_SIZE_PATTERNS: Array<[EmployerSize, RegExp]> = [
  ['small', /\b(?:small(?:er)?|boutique|startup|start-up)\s+(?:employers?|companies|businesses|firms?|organi[sz]ations?)\b|\bsmall(?:er)?\b/i],
  ['mid', /\b(?:mid[- ]sized|medium[- ]sized|medium)\s+(?:employers?|companies|businesses|firms?)\b|\bmid[- ]sized\b/i],
  ['large', /\b(?:large|big)\s+(?:employers?|companies|businesses|firms?)\b|\blarge\b/i],
  ['enterprise', /\b(?:enterprise|very large|10,?000\+?)\b/i],
];

function extractEmployerSizes(text: string): EmployerSize[] {
  return EMPLOYER_SIZE_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([size]) => size);
}

function extractIndustries(text: string): string[] {
  const match = /\bindustry\s*:?\s*([A-Za-z &/.-]+?)(?=[.;\n]|$)/i.exec(text) ?? /\b([a-z]+)\s+industry\b/i.exec(text);
  return match ? splitList(match[1]).map((item) => item.toLowerCase()) : [];
}

function extractPostingAge(text: string): number | undefined {
  const match = /(?:posted|newer than|within|last|in the last|no older than)\s+(\d{1,2})\s+days?/i.exec(text)
    ?? /(\d{1,2})\s+days?\s+(?:old|or newer|ago)/i.exec(text);
  return match ? Number(match[1]) : undefined;
}

function parseFieldsFromText(text: string) {
  const { locations, stateCodes } = parseLocations(text);
  const workArrangements = extractArrangements(text);
  const money = parseMoney(text);
  return {
    titles: extractTitles(text),
    responsibilities: extractResponsibilities(text),
    minimumPay: money.amount,
    payCurrency: money.currency,
    locations,
    remoteStates: workArrangements.includes('remote') ? stateCodes : [],
    workArrangements,
    hybridLocations: parseHybridLocations(text),
    ...extractCommuting(text),
    seniority: extractSeniority(text),
    employerSizes: extractEmployerSizes(text),
    industries: extractIndustries(text),
    exclusions: parseExclusions(text),
    postingAgeDays: extractPostingAge(text),
    preferDirectEmployers: /\b(?:direct[- ]employer|direct\s+(?:applications?|listings?|postings?)|employer\s+(?:career|site)|company\s+careers?)\b/i.test(text),
  };
}

const FIELD_KEYWORDS: Array<[FilterField, RegExp]> = [
  ['minimumPay', /\b(?:pay|salary|wage|compensation|\$|usd)\b/i],
  ['titles', /\b(?:title|titles|role|roles|position|positions)\b/i],
  ['responsibilities', /\b(?:dut|responsibilit)/i],
  ['hybridLocations', /\bhybrid\b/i],
  ['remoteStates', /\bremote\b/i],
  ['workArrangements', /\b(?:remote|hybrid|on-?site|in[- ]office)\b/i],
  ['commutingDistance', /\b(?:commut|miles?|mi)\b/i],
  ['locations', /\b(?:location|located|city|state|onsite|on-site|commut)\b/i],
  ['seniority', /\b(?:entry|junior|mid[- ]level|senior|lead|principal|director|executive)\b/i],
  ['employerSizes', /\b(?:employer|company size|small|mid[- ]sized|large|enterprise|headcount|employees)\b/i],
  ['industries', /\bindustry\b/i],
  ['exclusions', /\b(?:exclude|excluding|avoid|without|no agencies|not)\b/i],
  ['postingAge', /\b(?:posted|days? old|days? ago|newer than)\b/i],
  ['directEmployers', /\b(?:direct[- ]employer|direct\s+applications?|employer\s+(?:career|site))\b/i],
];

function presentFields(fields: ReturnType<typeof parseFieldsFromText>): FilterField[] {
  const out: FilterField[] = [];
  if (fields.titles.length) out.push('titles');
  if (fields.responsibilities.length) out.push('responsibilities');
  if (fields.minimumPay !== undefined) out.push('minimumPay');
  if (fields.locations.length) out.push('locations');
  if (fields.remoteStates.length) out.push('remoteStates');
  if (fields.workArrangements.length) out.push('workArrangements');
  if (fields.hybridLocations.length) out.push('hybridLocations');
  if (fields.commutingDistanceMiles !== undefined) out.push('commutingDistance');
  if (fields.seniority.length) out.push('seniority');
  if (fields.employerSizes.length) out.push('employerSizes');
  if (fields.industries.length) out.push('industries');
  if (fields.exclusions.length) out.push('exclusions');
  if (fields.postingAgeDays !== undefined) out.push('postingAge');
  if (fields.preferDirectEmployers) out.push('directEmployers');
  return out;
}

/** Fields whose clause uses a hard word ("must", "required", "only", "at least", "exclude", "no more than"). */
export function parseDealBreakers(text: string, fields: ReturnType<typeof parseFieldsFromText>): FilterField[] {
  const present = new Set(presentFields(fields));
  const hard = new Set<FilterField>();
  for (const clause of text.split(/[.;\n]+/)) {
    if (!/\b(?:must|required?|requires|deal[- ]?breaker|hard requirement|only|at least|at most|no more than|no less than|exclude|excluding)\b/i.test(clause)) continue;
    for (const [field, pattern] of FIELD_KEYWORDS) {
      if (present.has(field) && pattern.test(clause)) hard.add(field);
    }
  }
  // An exclusion the person stated is a hard limit by default.
  if (fields.exclusions.length) hard.add('exclusions');
  return FILTER_FIELDS.filter((field) => hard.has(field));
}

/** Turns a plain-language request into editable search filters. Never throws on vague text; validation reports gaps. */
export function parseSearchRequest(
  request: string,
  opts: { now?: number; id?: string; name?: string } = {},
): SavedSearchFilters {
  const text = clean(request);
  const now = opts.now ?? Date.now();
  const parsed = parseFieldsFromText(text);
  const dealBreakers = parseDealBreakers(text, parsed);
  const present = presentFields(parsed);
  const preferences = present.filter((field) => !dealBreakers.includes(field));
  return {
    id: opts.id ?? `search-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: opts.name?.trim() || (text ? `${text.slice(0, 60)}${text.length > 60 ? '…' : ''}` : 'New job search'),
    rawRequest: request,
    ...parsed,
    dealBreakers,
    preferences,
    createdAt: now,
    updatedAt: now,
  };
}

/** The supplied Alex example as an editable saved search. */
export function makeAlexSavedSearch(now = 0): SavedSearchFilters {
  return parseSearchRequest(ALEX_SAVED_SEARCH_REQUEST, { now, id: 'alex-accounting-ms', name: 'Alex: accounting roles, Mississippi and remote' });
}

function numericErrors(filters: SavedSearchFilters): string[] {
  const errors: string[] = [];
  if (filters.minimumPay !== undefined && (!Number.isFinite(filters.minimumPay) || filters.minimumPay <= 0)) errors.push('Minimum pay must be a positive number.');
  if (filters.commutingDistanceMiles !== undefined && (!Number.isFinite(filters.commutingDistanceMiles) || filters.commutingDistanceMiles <= 0 || filters.commutingDistanceMiles > 500)) errors.push('Commuting distance must be between 1 and 500 miles.');
  if (filters.postingAgeDays !== undefined && (!Number.isInteger(filters.postingAgeDays) || filters.postingAgeDays <= 0)) errors.push('Posting age must be a positive number of days.');
  return errors;
}

function listErrors(filters: SavedSearchFilters): string[] {
  const errors: string[] = [];
  for (const field of [...filters.dealBreakers, ...filters.preferences]) {
    if (!FILTER_FIELDS.includes(field)) errors.push(`Unknown filter field: ${String(field)}`);
  }
  const both = filters.dealBreakers.filter((field) => filters.preferences.includes(field));
  if (both.length) errors.push(`A field cannot be both a deal breaker and a preference: ${both.map((field) => FILTER_LABELS[field] ?? field).join(', ')}.`);
  if (filters.workArrangements.some((item) => !WORK_ARRANGEMENTS.includes(item))) errors.push('Choose remote, hybrid or on-site.');
  if (filters.employerSizes.some((item) => !EMPLOYER_SIZES.includes(item))) errors.push('Unknown employer size.');
  if (filters.seniority.some((item) => !SENIORITY_LEVELS.includes(item))) errors.push('Unknown seniority level.');
  return errors;
}

/** Checks a saved search. An empty list means it is valid. */
export function validateSavedSearch(filters: SavedSearchFilters): string[] {
  const errors: string[] = [];
  if (!filters.id.trim()) errors.push('The search needs an id.');
  if (!filters.name.trim()) errors.push('Give this saved search a name.');
  if (!filters.titles.length && !filters.responsibilities.length) errors.push('Add at least one job title or responsibility.');
  return uniq([...errors, ...numericErrors(filters), ...listErrors(filters)]);
}

/** Applies an edit (all lists and values are optional) and keeps hard and soft limits disjoint. */
export function editSavedSearch(filters: SavedSearchFilters, patch: SavedSearchPatch, now = Date.now()): SavedSearchFilters {
  const next: SavedSearchFilters = {
    ...filters,
    ...patch,
    titles: patch.titles ? uniq(patch.titles.map(tidyTitle)) : filters.titles,
    responsibilities: patch.responsibilities ? uniq(patch.responsibilities.map((item) => item.toLowerCase())) : filters.responsibilities,
    locations: patch.locations ? uniq(patch.locations) : filters.locations,
    remoteStates: patch.remoteStates ? uniq(patch.remoteStates.map((code) => code.toUpperCase())) : filters.remoteStates,
    workArrangements: patch.workArrangements ? uniq(patch.workArrangements) as WorkArrangement[] : filters.workArrangements,
    hybridLocations: patch.hybridLocations ? uniq(patch.hybridLocations) : filters.hybridLocations,
    commutingLocations: patch.commutingLocations ? uniq(patch.commutingLocations) : filters.commutingLocations,
    seniority: patch.seniority ? uniq(patch.seniority) as SeniorityLevel[] : filters.seniority,
    employerSizes: patch.employerSizes ? uniq(patch.employerSizes) as EmployerSize[] : filters.employerSizes,
    industries: patch.industries ? uniq(patch.industries.map((item) => item.toLowerCase())) : filters.industries,
    exclusions: patch.exclusions ? uniq(patch.exclusions.map((item) => item.toLowerCase())) : filters.exclusions,
    dealBreakers: patch.dealBreakers ? FILTER_FIELDS.filter((field) => patch.dealBreakers!.includes(field)) : filters.dealBreakers,
    preferences: patch.preferences ? FILTER_FIELDS.filter((field) => patch.preferences!.includes(field)) : filters.preferences,
    updatedAt: now,
  };
  if (patch.dealBreakers) next.preferences = next.preferences.filter((field) => !next.dealBreakers.includes(field));
  if (patch.preferences) next.dealBreakers = next.dealBreakers.filter((field) => !next.preferences.includes(field));
  return next;
}

/** Limits that were not stated, kept visible so the person knows what the search cannot judge yet. */
export function unknownFilterDetails(filters: SavedSearchFilters): FilterUnknown[] {
  const out: FilterUnknown[] = [];
  if (filters.minimumPay === undefined) out.push({ field: 'minimumPay', message: 'No minimum pay is set. Pay is unknown for results that do not state it.' });
  if (!filters.locations.length && !filters.hybridLocations.length && !filters.commutingLocations.length && !filters.workArrangements.length) {
    out.push({ field: 'locations', message: 'No location or work arrangement is set. Location restrictions are unknown.' });
  }
  if (filters.workArrangements.includes('remote') && !filters.remoteStates.length) {
    out.push({ field: 'remoteStates', message: 'Remote eligibility by state is not set. Check each state before you rely on it.' });
  }
  if (filters.postingAgeDays === undefined) out.push({ field: 'postingAge', message: 'No posting age limit is set. Check the posting date before you apply.' });
  return out;
}

function formatCommute(filters: SavedSearchFilters): string {
  if (filters.commutingDistanceMiles === undefined) return '';
  const places = filters.commutingLocations.length ? ` of ${filters.commutingLocations.join(', ')}` : '';
  return `${filters.commutingDistanceMiles} miles${places}`;
}

const FIELD_DESCRIBERS: Record<FilterField, (filters: SavedSearchFilters) => string> = {
  titles: (filters) => filters.titles.join(', '),
  responsibilities: (filters) => filters.responsibilities.join(', '),
  minimumPay: (filters) => (filters.minimumPay === undefined ? '' : `${filters.payCurrency ?? ''}${filters.minimumPay.toLocaleString('en-US')}`.trim()),
  locations: (filters) => filters.locations.join(', '),
  remoteStates: (filters) => filters.remoteStates.join(', '),
  workArrangements: (filters) => filters.workArrangements.join(', '),
  hybridLocations: (filters) => filters.hybridLocations.join(', '),
  commutingDistance: formatCommute,
  seniority: (filters) => filters.seniority.join(', '),
  employerSizes: (filters) => filters.employerSizes.join(', '),
  industries: (filters) => filters.industries.join(', '),
  exclusions: (filters) => filters.exclusions.join(', '),
  postingAge: (filters) => (filters.postingAgeDays === undefined ? '' : `posted within ${filters.postingAgeDays} days`),
  directEmployers: (filters) => (filters.preferDirectEmployers ? 'Prefer direct employer applications' : ''),
};

/** Plain lines for review: which limits are hard, which are soft, and what is unknown. */
export function describeSavedSearch(filters: SavedSearchFilters): { hard: string[]; soft: string[]; unknown: FilterUnknown[] } {
  const line = (field: FilterField): string => {
    const value = FIELD_DESCRIBERS[field](filters);
    return value ? `${FILTER_LABELS[field]}: ${value}` : '';
  };
  return {
    hard: filters.dealBreakers.map(line).filter(Boolean),
    soft: filters.preferences.map(line).filter(Boolean),
    unknown: unknownFilterDetails(filters),
  };
}
