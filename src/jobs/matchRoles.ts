/**
 * Scores job posts against what the person said they want: a role they named, a way of working they picked,
 * a minimum pay and the places they can reach. Pure, so the matching list and the tests use the same rules.
 */
import { WORK_PLACE_LABEL, type JobPreferences, type WorkPlace } from './jobPreferences';

export interface JobPost {
  id: string;
  title: string;
  place: WorkPlace;
  location: string;
  yearlyPay?: number;
}

export interface RoleMatch {
  post: JobPost;
  score: number;
  /** Plain reasons shown under the job, so the person can see why it was suggested. */
  reasons: string[];
  /** Reasons it may not fit. Shown too, so nothing is hidden. */
  concerns: string[];
}

function roleWords(roles: string): string[] {
  return roles.toLowerCase().split(/[,\n]+/).map((r) => r.trim()).filter((r) => r.length > 0);
}

/** Scores a post. Higher is a better fit. Returns null when the post is ruled out by a hard limit. */
export function matchPost(post: JobPost, p: JobPreferences): RoleMatch | null {
  const reasons: string[] = [];
  const concerns: string[] = [];
  let score = 0;

  const wanted = roleWords(p.roles);
  const title = post.title.toLowerCase();
  if (wanted.length > 0) {
    if (!wanted.some((w) => title.includes(w))) return null;
    score += 3;
    reasons.push('Matches a role you named');
  }

  if (p.places.length > 0) {
    if (p.places.includes(post.place)) { score += 2; reasons.push(`${WORK_PLACE_LABEL[post.place]} is one of your ways of working`); }
    else { return null; }
  }

  if (p.minimumPay.trim() !== '' && post.yearlyPay !== undefined) {
    const floor = Number(p.minimumPay);
    if (Number.isFinite(floor) && post.yearlyPay < floor) return null;
    if (Number.isFinite(floor)) { score += 1; reasons.push('Pay meets your minimum'); }
  } else if (post.yearlyPay === undefined) {
    concerns.push('Pay is not listed');
  }

  if (p.locations.trim() !== '' && post.place !== 'remote') {
    const near = p.locations.toLowerCase().split(/[,\n]+/).map((l) => l.trim()).filter(Boolean)
      .some((l) => post.location.toLowerCase().includes(l));
    if (near) { score += 1; reasons.push(`In ${post.location}`); }
    else concerns.push(`Based in ${post.location}, not a place you named`);
  }

  if (score === 0) return null;
  return { post, score, reasons, concerns };
}

/** Best fits first. Posts ruled out by a hard limit are left out. */
export function matchRoles(posts: JobPost[], p: JobPreferences): RoleMatch[] {
  return posts
    .map((post) => matchPost(post, p))
    .filter((m): m is RoleMatch => m !== null)
    .sort((a, b) => b.score - a.score);
}
