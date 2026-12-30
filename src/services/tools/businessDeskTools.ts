/**
 * AI tool: the Business desk. Content repurposing, campaign/UTM links, client document templates, the weekly
 * pipeline review, after-campaign review and a monthly snapshot. It saves and prints text only: it never posts,
 * sends, submits or contacts anyone, and it never invents metrics, revenue, pricing or claims.
 */
import type { ToolDefinition } from './types';
import { useProjectStore } from '../../stores/projectStore';
import { isProtectedProjectUnlocked } from '../../stores/protectionState';
import { businessProfileFor } from '../../leads/runLeadSearch';
import { REPURPOSE_PLATFORMS, repurposeContent, type RepurposePlatform } from '../../business/repurpose';
import { buildMonthlySnapshot, buildUtmUrl } from '../../business/utmBuilder';
import { CLIENT_TEMPLATES, renderClientTemplate, type ClientTemplateKind } from '../../business/clientTemplates';
import { reviewCampaign, type CampaignMetricInput, type CampaignRowLike } from '../../business/campaignReview';
import {
  buildPipelineView, weeklyPipelineReview, type BusinessProfile, type WeeklyMetrics,
} from '../../business/leadPipeline';
import { useLeads } from '../../leads/leadStore';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const EMPTY_PROFILE = {} as BusinessProfile;

function profileFor(projectId?: string): BusinessProfile {
  return businessProfileFor(projectId) ?? EMPTY_PROFILE;
}

function parseNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = str(value).replace(/[$,\s]/g, '');
  if (!text) return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
}

function parsePlatforms(value: unknown): RepurposePlatform[] | undefined {
  const text = str(value);
  if (!text) return undefined;
  const wanted = text.toLowerCase().split(/[,;/|]+/).map((p) => p.trim()).filter(Boolean);
  const ids: RepurposePlatform[] = [];
  for (const part of wanted) {
    const hit = REPURPOSE_PLATFORMS.find((p) => p.id === part || p.label.toLowerCase() === part)
      ?? REPURPOSE_PLATFORMS.find((p) => p.id.includes(part) || part.includes(p.id));
    if (!hit) throw new Error(`Unknown platform "${part}". Use one of: ${REPURPOSE_PLATFORMS.map((p) => p.id).join(', ')}.`);
    if (!ids.includes(hit.id)) ids.push(hit.id);
  }
  return ids;
}

function jsonArg<T>(value: unknown, name: string): T[] {
  if (Array.isArray(value)) return value as T[];
  const text = str(value);
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error('not a list');
    return parsed as T[];
  } catch {
    throw new Error(`${name} must be a JSON list, for example [{"platform":"instagram","format":"Reel","localTime":"7:00 AM","leads":2}].`);
  }
}

function repurposeAction(args: Record<string, unknown>, profile: BusinessProfile): string {
  const result = repurposeContent({
    source: str(args.source),
    claim: str(args.claim) || undefined,
    claimSource: str(args.claim_source) || undefined,
    keywords: str(args.keywords) ? str(args.keywords).split(/[,;]+/).map((s) => s.trim()).filter(Boolean) : undefined,
    platforms: parsePlatforms(args.platforms),
    profile,
  });
  const lines = result.variants.map((v) => `### ${v.label}\n${v.text}\nSource or claim: ${v.sourceOrClaim}\nNote: ${v.notes}`);
  return `Original claim and source kept on every variant: ${result.sourceOrClaim}\n\n${lines.join('\n\n')}\n\n${result.boundary}`;
}

function utmAction(args: Record<string, unknown>): string {
  const result = buildUtmUrl({
    baseUrl: str(args.url), source: str(args.source), medium: str(args.medium), campaign: str(args.campaign),
    term: str(args.term) || undefined, content: str(args.content) || undefined,
  });
  return `Campaign link:\n${result.url}\n\nFields: ${Object.entries(result.params).map(([k, v]) => `${k}=${v}`).join(', ')}. Paste this link into the post, email or ad yourself. Nothing was published or posted.`;
}

function templateAction(args: Record<string, unknown>, profile: BusinessProfile): string {
  const kind = (str(args.template) || str(args.kind) || 'proposal') as ClientTemplateKind;
  if (!CLIENT_TEMPLATES.some((t) => t.id === kind)) {
    throw new Error(`template must be one of: ${CLIENT_TEMPLATES.map((t) => t.id).join(', ')}.`);
  }
  const text = renderClientTemplate({ kind, clientName: str(args.client) || undefined, date: str(args.date) || undefined, profile });
  return `${text}\n\nFilled only from the saved Business Profile and the client name you gave. Anything unknown stays in [brackets]; review it and fill it in yourself before sending. Nothing was sent.`;
}

function pipelineText(args: Record<string, unknown>, projectId?: string): string {
  const leads = useLeads.getState().leads(projectId);
  const practice = require('../../practice/practiceStore') as typeof import('../../practice/practiceStore');
  const outreach = require('../../outreach/outreachStore') as typeof import('../../outreach/outreachStore');
  const clients = practice.usePractice.getState().getWorkspace(projectId).clients;
  const prospects = outreach.useOutreach.getState().getProspects(projectId);
  const metrics: WeeklyMetrics = {};
  for (const key of ['replies', 'meetings', 'signedWork'] as const) {
    const n = parseNumber(args[key]);
    if (n !== undefined && n >= 0) metrics[key] = Math.round(n);
  }
  const revenue = parseNumber(args.revenue);
  if (revenue !== undefined && revenue >= 0) metrics.revenueCents = Math.round(revenue * 100);
  const review = weeklyPipelineReview({ leads, clients, prospects, metrics, now: Date.now() });
  const rows = buildPipelineView({ leads, clients, prospects }).slice(0, 25);
  const rowLines = rows.map((r) => `- [${r.source}] ${r.name} — ${r.stage}${r.owner ? `; owner ${r.owner}` : ''}${r.nextStep ? `; next: ${r.nextStep}${r.dueDate ? ` by ${r.dueDate}` : ''}` : ''}${r.lastContactAt ? `; last contact ${new Date(r.lastContactAt).toISOString().slice(0, 10)}` : ''}`).join('\n');
  const followUps = review.followUpsDue.length
    ? `\n\nFollow-ups due:\n${review.followUpsDue.map((f) => `- ${f.name}: ${f.nextStep} (due ${f.dueDate}${f.owner ? `, ${f.owner}` : ''})`).join('\n')}` : '';
  const gaps = review.dataGaps.length ? `\n\nNot entered yet:\n${review.dataGaps.map((g) => `- ${g}`).join('\n')}` : '';
  return `Weekly pipeline review (saved records and numbers you entered only; never a forecast):\n${review.summaryLines.map((l) => `- ${l}`).join('\n')}${followUps}${gaps}\n\nPipeline:\n${rowLines || '- No leads, clients or prospects yet.'}\n\nFocus on real conversations, due follow-ups and signed work rather than reach alone. Nothing was sent to anyone.`;
}

function campaignReviewAction(args: Record<string, unknown>): string {
  const rows = jsonArg<CampaignRowLike>(args.rows, 'rows');
  const metrics = jsonArg<CampaignMetricInput>(args.metrics, 'metrics');
  if (!rows.length) throw new Error('rows must list at least one scheduled post: [{"platform":"instagram","format":"Reel","localTime":"7:00 AM"}].');
  const comparedBy = (str(args.compared_by) || 'leads') as 'leads' | 'engagement' | 'clicks' | 'reach';
  const result = reviewCampaign({ rows, metrics, comparedBy });
  const lines = result.rows.map((r) => `- ${r.platform} ${r.format} at ${r.localTime}: ${r.status === 'has-results' ? `reach ${r.reach ?? 'not entered'}, engagement ${r.engagement ?? 'not entered'}, clicks ${r.clicks ?? 'not entered'}, leads ${r.leads ?? 'not entered'}, replies ${r.replies ?? 'not entered'}. ${r.adjustment} (${r.reason})` : r.adjustment}`);
  return `After-campaign review (compared by ${result.comparedBy}):\n${result.summary.map((s) => `- ${s}`).join('\n')}\n\nSlots:\n${lines.join('\n')}\n\n${result.disclaimer}`;
}

function snapshotAction(args: Record<string, unknown>): string {
  const revenue = parseNumber(args.revenue);
  const adSpend = parseNumber(args.ad_spend);
  const snapshot = buildMonthlySnapshot({
    month: str(args.month),
    postsPublished: parseNumber(args.posts_published),
    leads: parseNumber(args.leads),
    replies: parseNumber(args.replies),
    meetings: parseNumber(args.meetings),
    proposals: parseNumber(args.proposals),
    signedWork: parseNumber(args.signed_work),
    revenueCents: revenue !== undefined ? Math.round(revenue * 100) : undefined,
    adSpendCents: adSpend !== undefined ? Math.round(adSpend * 100) : undefined,
  });
  return `Monthly snapshot (numbers you entered only; missing fields stay blank):\n${snapshot.lines.map((l) => `- ${l}`).join('\n')}`;
}

/** Runs the business_desk tool. */
export function runBusinessDeskTool(args: Record<string, unknown>, projectId?: string): string {
  if (projectId) {
    const project = useProjectStore.getState().getProject(projectId);
    if (project?.pinVerifier && !isProtectedProjectUnlocked(projectId)) throw new Error('Unlock this project with its PIN to use the Business desk.');
  }
  const action = str(args.action).toLowerCase().replace(/[\s-]+/g, '_');
  const profile = profileFor(projectId);
  if (action === 'repurpose' || action === 'repurpose_content') return repurposeAction(args, profile);
  if (action === 'utm' || action === 'utm_link' || action === 'campaign_link') return utmAction(args);
  if (action === 'template' || action === 'templates' || action === 'client_template') return templateAction(args, profile);
  if (action === 'pipeline' || action === 'weekly_review') return pipelineText(args, projectId);
  if (action === 'campaign_review' || action === 'after_campaign_review') return campaignReviewAction(args);
  if (action === 'monthly_snapshot' || action === 'snapshot') return snapshotAction(args);
  throw new Error('business_desk needs action: repurpose, utm, template, pipeline, campaign_review or monthly_snapshot.');
}

export const BUSINESS_DESK_TOOL_IDS = new Set(['business_desk']);

export const BUSINESS_DESK_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'business_desk', name: 'business_desk', displayName: 'Business desk', icon: 'trending-up',
    description: 'Tools for running a small business: turn one approved post into platform-specific variants while keeping its claim and source (repurpose); build a campaign/UTM link (utm); fill a proposal, discovery-call, onboarding or client check-in template from the saved Business Profile (template); review a campaign against performance numbers the person enters and suggest controlled adjustments (campaign_review); make a monthly activity and outcomes snapshot from numbers the person enters (monthly_snapshot); and review the project pipeline and week (pipeline). Use the Business Profile fields as the source of truth and ask only for missing information. Never invent history, clients, outcomes, pricing, credentials, statistics, testimonials, claims, revenue, reach or leads. This tool never posts, sends, submits forms or contacts anyone: it prints and saves text for the person to review.',
    parameters: {
      action: {
        type: 'string', required: true,
        description: 'Which business desk action to run: repurpose, utm, template, pipeline, campaign_review, monthly_snapshot',
        enum: ['repurpose', 'utm', 'template', 'pipeline', 'campaign_review', 'monthly_snapshot'],
      },
      source: { type: 'string', description: 'For repurpose: the approved original post or text' },
      claim: { type: 'string', description: 'For repurpose: a key claim or sentence that must stay unchanged' },
      claim_source: { type: 'string', description: 'For repurpose: where the claim came from (link, report, or "our own service description")' },
      keywords: { type: 'string', description: 'For repurpose: comma-separated topic words for hashtags (optional)' },
      platforms: { type: 'string', description: 'For repurpose: comma-separated platforms: instagram, facebook, linkedin, x, tiktok, email, google_business (default all)' },
      url: { type: 'string', description: 'For utm: the full page address to tag, starting with https://' },
      medium: { type: 'string', description: 'For utm: channel type, such as social, email, cpc' },
      campaign: { type: 'string', description: 'For utm: campaign name, such as spring-checkin' },
      term: { type: 'string', description: 'For utm: optional paid keyword' },
      content: { type: 'string', description: 'For utm: optional variant name, such as carousel-a' },
      template: { type: 'string', description: 'For template: proposal, discovery_call, onboarding or client_check_in', enum: ['proposal', 'discovery_call', 'onboarding', 'client_check_in'] },
      client: { type: 'string', description: 'For template: client name (optional; left as a bracket prompt when missing)' },
      date: { type: 'string', description: 'For template: date to show on the document (optional)' },
      rows: { type: 'string', description: 'For campaign_review: JSON list of scheduled posts, each with platform, format, localTime' },
      metrics: { type: 'string', description: 'For campaign_review: JSON list of the person\'s own numbers per post (platform, format, localTime, reach, engagement, clicks, leads, replies, notes); leave out unknown numbers' },
      compared_by: { type: 'string', description: 'For campaign_review: leads, engagement, clicks or reach (default leads)', enum: ['leads', 'engagement', 'clicks', 'reach'] },
      month: { type: 'string', description: 'For monthly_snapshot: YYYY-MM' },
      posts_published: { type: 'string', description: 'For monthly_snapshot: posts published (optional)' },
      leads: { type: 'string', description: 'For monthly_snapshot: new leads (optional)' },
      replies: { type: 'string', description: 'For monthly_snapshot or pipeline: replies count (optional)' },
      meetings: { type: 'string', description: 'For monthly_snapshot or pipeline: meetings count (optional)' },
      proposals: { type: 'string', description: 'For monthly_snapshot: proposals sent (optional)' },
      signed_work: { type: 'string', description: 'For monthly_snapshot: signed work count (optional)' },
      signedWork: { type: 'string', description: 'For pipeline: signed work counted outside Atlantis this week (optional)' },
      revenue: { type: 'string', description: 'For monthly_snapshot or pipeline: revenue amount in currency units (optional)' },
      ad_spend: { type: 'string', description: 'For monthly_snapshot: ad spend amount in currency units (optional)' },
    },
  },
];
