/** Searches the project documents, the offline library and the web for one question, and labels each source. */
import { logIgnored } from '../utils/logIgnored';
import { supersededEditions } from '../standards/taxSources';
import { profileFor, sourceContext } from '../standards/profiles';
import { ragService } from '../services/rag';
import { LearnConfig, ReportSource } from './store';
import logger from '../utils/logger';
import { stripInjection } from './sourceSafety';

// ------------------------------------------------------------------ research
/** What the learner read for a question: the text it is shown (each source numbered) and the same sources as a list. */
export interface Research { text: string; list: ReportSource[]; /** How the project's documents were searched: 'semantic', 'lexical' (keywords only), or 'none-indexed' / 'none-matching'. */ retrieval?: string }

export async function research(cfg: LearnConfig, query: string): Promise<Research> {
  const found: Array<{ title: string; kind: ReportSource['kind']; content: string; url?: string; sourceId?: string; locator?: string }> = [];
  let retrieval: string | undefined;
  if (cfg.projectId) {
    try {
      const res: any = await ragService.searchProject(cfg.projectId, query);
      retrieval = res?.evidence;
      const old = supersededEditions((res?.chunks || []).map((c: any) => String(c.name)));
      (res?.chunks || []).filter((c: any) => !old.has(String(c.name))).slice(0, 3).forEach((c: any) => found.push({ title: String(c.name), kind: 'project', content: String(c.content).replace(/\s+/g, ' ').slice(0, 800), sourceId: c.doc_id != null ? `${cfg.projectId}:document:${c.doc_id}` : undefined, locator: c.position != null ? `chunk ${c.position}` : undefined }));
    } catch (e) { logger.log(`[Learning] knowledge search failed: ${String(e)}`); }
  }
  if (cfg.useLibrary) {
    try {
      const { searchLibrary, readArticle } = require('../atlasTools/offlineLibrary');
      const hits = await searchLibrary(query, 2);
      for (const h of hits.slice(0, 1)) {
        const a = await readArticle(h.uri, h.path, 900);
        found.push({ title: `${h.library}: ${a.title}`, kind: 'library', content: a.text.replace(/\s+/g, ' ').slice(0, 800) });
      }
    } catch (skippedError) { /* no library */ logIgnored('engine.ts line 160')(skippedError); }
  }
  if (cfg.useWeb) {
    try {
      const { offGridOn } = require('../atlasTools/offGrid');
      if (!offGridOn()) {
        const { searchWeb } = require('../services/tools/webSearchProviders');
        const domains = (cfg.webDomains || '').split(',').map((d: string) => d.trim().toLowerCase()).filter(Boolean);
        const webQuery = domains.length ? `${query} site:${domains.join(' OR site:')}` : query;
        const r = await searchWeb(webQuery, (q: string) => require('../services/tools/handlers').braveSearch(q));
        const results: any[] = domains.length
          ? r.results.filter((w: any) => domains.some((d: string) => (w.url || '').toLowerCase().includes(d)))
          : r.results;
        results.slice(0, 2).forEach((w: any) => { if (w.snippet) found.push({ title: String(w.title), kind: 'web', content: w.snippet.slice(0, 500), url: w.url }); });
      }
    } catch (skippedError) { /* offline */ logIgnored('engine.ts line 175')(skippedError); }
  }
  let removed = 0;
  for (const f of found) { const safe = stripInjection(f.content); f.content = safe.text; removed += safe.removed; }
  if (removed) logger.log(`[Learning] removed ${removed} instruction-like sentence(s) from retrieved sources`);
  // The subject's source profile (tax, accounting, markets, law, or the person's own) sets the order of authority the learner is told,
  // labels each source with what it is, and leaves out an older edition when a newer one of the same work was found.
  const titles = found.map((f) => f.title);
  const ctx = sourceContext(profileFor(cfg.profileId, cfg.customProfile, titles), { custom: cfg.sourceRules, guide: cfg.sourceGuide, names: titles, query, chunkNames: titles, now: new Date() });
  const kept = found.filter((f) => !ctx.retired.has(f.title));
  const heading = ctx.rules ? `${[ctx.rules, ctx.notes].filter(Boolean).join(' ')}\n\n` : '';
  return {
    retrieval,
    text: heading + kept.map((f, i) => `[${i + 1}] (${f.title}${ctx.label?.(f.title) ? '; '.concat(String(ctx.label(f.title))) : ''}) ${f.content}`).join('\n\n'),
    list: kept.map((f, i) => ({ n: i + 1, title: f.title, kind: f.kind, url: f.url, sourceId: f.sourceId, locator: f.locator, passage: f.content, retrievedAt: new Date().toISOString() })),
  };
}
