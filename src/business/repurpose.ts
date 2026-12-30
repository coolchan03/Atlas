/**
 * Reusable content repurposing: turns one approved post into platform-specific variants while keeping the
 * original claim and source beside every variant. Pure text transforms; it never adds facts, stats or claims,
 * and it never posts anything. The person copies the variants and publishes them.
 */
import type { BusinessProfile } from './businessProfile';

export type RepurposePlatform = 'instagram' | 'facebook' | 'linkedin' | 'x' | 'tiktok' | 'email' | 'google_business';

export const REPURPOSE_PLATFORMS: ReadonlyArray<{ id: RepurposePlatform; label: string }> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'tiktok', label: 'TikTok script' },
  { id: 'email', label: 'Email' },
  { id: 'google_business', label: 'Google Business Profile' },
];

export interface RepurposeInput {
  /** The approved original post or text. Required. */
  source: string;
  /** Where the original claim came from (link, report, or "our own service description"). */
  claimSource?: string;
  /** Optional short claim or key sentence that must stay unchanged in every variant. */
  claim?: string;
  /** Optional topic word list for hashtags; derived from the post itself when empty. */
  keywords?: string[];
  profile?: BusinessProfile;
  platforms?: RepurposePlatform[];
}

export interface RepurposeVariant {
  platform: RepurposePlatform;
  label: string;
  text: string;
  hashtags: string[];
  /** The original claim and where it came from, kept beside the variant so a fact is never detached from its source. */
  sourceOrClaim: string;
  notes: string;
}

export interface RepurposeResult {
  variants: RepurposeVariant[];
  sourceOrClaim: string;
  boundary: string;
}

export const REPURPOSE_BOUNDARY = 'Variants only. Nothing was posted. Review each variant and publish it yourself on the platform. Every variant keeps the original claim and source; do not add facts, numbers or promises that are not in the approved post.';

const clean = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, Math.max(0, n - 1)).trimEnd()}…` : text);

const STOP = new Set(['the', 'and', 'for', 'with', 'you', 'your', 'are', 'that', 'this', 'from', 'have', 'our', 'was', 'were', 'will', 'can', 'not', 'but', 'they', 'them', 'their', 'how', 'why', 'what', 'when', 'who', 'all', 'more', 'into', 'out', 'about', 'than', 'then', 'also', 'just']);

/** Hashtags from the approved post words (or given keywords). Keeps 3-5 specific words, never generic filler. */
export function hashtagsFor(text: string, keywords: string[] = []): string[] {
  const given = keywords.map((k) => clean(k).replace(/^#/, '').replace(/[^a-zA-Z0-9]+/g, '')).filter(Boolean);
  const words = clean(text).split(/[^a-zA-Z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w.toLowerCase()));
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w.toLowerCase(), (counts.get(w.toLowerCase()) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || wordScore(b[0]) - wordScore(a[0])).map(([w]) => w);
  const picked: string[] = [];
  for (const raw of [...given, ...top]) {
    const tag = raw.replace(/[^a-zA-Z0-9]/g, '');
    if (tag.length < 3) continue;
    const key = tag.toLowerCase();
    if (picked.some((p) => p.toLowerCase() === key)) continue;
    picked.push(tag);
    if (picked.length >= 5) break;
  }
  return picked.slice(0, 5);
}

function wordScore(word: string): number {
  return Math.min(word.length, 12);
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

function hashtagLine(tags: string[]): string {
  return tags.length ? tags.map((t) => `#${t}`).join(' ') : '';
}

/** The claim line kept in each variant. Falls back to the first sentence of the approved post. */
export function sourceClaimLine(input: Pick<RepurposeInput, 'source' | 'claim' | 'claimSource'>): string {
  const claim = clean(input.claim) || sentences(clean(input.source))[0] || clean(input.source);
  const from = clean(input.claimSource);
  return from ? `${claim} (Source: ${from})` : `${claim} (Source: approved post)`;
}

/**
 * Builds platform-specific variants of one approved post. Times, formats, hooks and calls to action differ by
 * platform; the claim and source line stay in every variant.
 */
export function repurposeContent(input: RepurposeInput): RepurposeResult {
  const source = clean(input.source);
  if (!source) throw new Error('Give the approved post or text to repurpose.');
  const profile = input.profile;
  const sourceOrClaim = sourceClaimLine(input);
  const tags = hashtagsFor(source, input.keywords ?? []);
  const hook = clip(sentences(source)[0] ?? source, 110);
  const bodySentences = sentences(source).slice(1);
  const core = bodySentences.length ? bodySentences.join(' ') : source;
  const cta = clean(profile?.goals?.[0]) ? `Next step: ${clip(clean(profile?.goals?.[0]), 80)}.` : '[Add one clear next step for the reader]';
  const business = clean(profile?.businessName) || '[Your business]';
  const wanted = input.platforms?.length ? input.platforms : REPURPOSE_PLATFORMS.map((p) => p.id);
  const make = (platform: RepurposePlatform): RepurposeVariant => {
    const label = REPURPOSE_PLATFORMS.find((p) => p.id === platform)?.label ?? platform;
    if (platform === 'x') {
      const xBody = clip(`${hook}\n\n${sourceOrClaim}\n\n${cta}`, 280);
      return { platform, label, text: xBody, hashtags: tags.slice(0, 2), sourceOrClaim, notes: 'Short post; the claim and source are kept in sourceOrClaim and clipped to fit if needed.' };
    }
    if (platform === 'instagram') {
      return {
        platform, label, hashtags: tags,
        text: `${hook}\n\n${core}\n\n${sourceOrClaim}\n\n${cta}\n\n${hashtagLine(tags)}`.trim(),
        sourceOrClaim, notes: 'Caption with a first-line hook and 3-5 specific hashtags. Add your own photo or short video; do not add claims.',
      };
    }
    if (platform === 'facebook') {
      return {
        platform, label, hashtags: tags.slice(0, 2),
        text: `${hook}\n\n${core}\n\n${sourceOrClaim}\n\nWhat has worked for you with this? ${cta}`.trim(),
        sourceOrClaim, notes: 'Conversational post for your Page; reply to comments yourself.',
      };
    }
    if (platform === 'linkedin') {
      return {
        platform, label, hashtags: tags.slice(0, 3),
        text: `${hook}\n\n${core}\n\n${sourceOrClaim}\n\n${cta}\n\nWhat would you add from your own experience?`.trim(),
        sourceOrClaim, notes: 'Professional opening; keep the claim and source visible, and do not add results you cannot show.',
      };
    }
    if (platform === 'tiktok') {
      return {
        platform, label, hashtags: tags.slice(0, 3),
        text: [
          `Hook (first 2 seconds, on screen and spoken): ${hook}`,
          `Scene 1: show the problem or result in plain words. Say: "${clip(core, 180)}"`,
          'Scene 2: show the one useful step. Keep on-screen text short.',
          `Close: "${cta}" On-screen source card: "${sourceOrClaim}"`,
          hashtagLine(tags.slice(0, 3)),
        ].filter(Boolean).join('\n'),
        sourceOrClaim, notes: 'Three-scene script. Put the source card on screen so the claim stays with its source.',
      };
    }
    if (platform === 'email') {
      return {
        platform, label, hashtags: [],
        text: `Subject: ${hook}\n\nHello,\n\n${core}\n\n${sourceOrClaim}\n\n${cta}\n\n${business}`.trim(),
        sourceOrClaim, notes: 'One clear subject and one call to action. Send only to people who asked to hear from you.',
      };
    }
    return {
      platform, label, hashtags: tags.slice(0, 2),
      text: `${hook}\n\n${core}\n\n${sourceOrClaim}\n\n${cta}`.trim(),
      sourceOrClaim, notes: 'Short local update; no link needed unless it adds the same claim.',
    };
  };
  const variants = wanted.filter((p, i) => wanted.indexOf(p) === i).map(make);
  return { variants, sourceOrClaim, boundary: REPURPOSE_BOUNDARY };
}
