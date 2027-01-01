/* eslint-disable no-control-regex -- control characters are stripped from exported HTML text. */
/** Safe HTML export for live artifacts and small multi-page sites. All user text is escaped; scripts are blocked by CSP. */
import type { Artifact, DocArtifact, SheetArtifact, SlidesArtifact, DashboardArtifact } from './artifacts';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.5;color:#1b2430;background:#f6f8fa}
main{max-width:920px;margin:0 auto;padding:28px 20px 60px}h1,h2,h3{line-height:1.2}
.card{background:#fff;border:1px solid #d9e1e8;border-radius:12px;padding:20px;margin:16px 0}
pre{background:#f1f5f9;padding:12px;border-radius:8px;overflow:auto;white-space:pre-wrap}
blockquote{border-left:3px solid #94a3b8;margin:8px 0;padding:4px 12px;color:#475569}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}.metric{background:#f8fafc;border:1px solid #dbe4ec;border-radius:10px;padding:14px}
.metric strong{display:block;font-size:1.5rem}.bullets{margin-top:8px}.muted{color:#64748b}
nav a{display:inline-block;margin:4px 12px 4px 0;color:#1d4ed8}`;

/** Full standalone HTML document for one artifact. */
export function buildArtifactHtml(artifact: Artifact): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>${escapeHtml(artifact.title)}</title><style>${CSS}</style></head>
<body><main><h1>${escapeHtml(artifact.title)}</h1>${artifactBodyHtml(artifact)}</main></body></html>`;
}

function docBodyHtml(artifact: DocArtifact): string {
  if (!artifact.blocks.length) return '<p class="muted">This document is empty.</p>';
  return artifact.blocks.map((block) => {
    const text = escapeHtml(block.text).replace(/\n/g, '<br>');
    if (block.style === 'heading') return `<h2>${text}</h2>`;
    if (block.style === 'code') return `<pre><code>${text}</code></pre>`;
    if (block.style === 'quote') return `<blockquote>${text}</blockquote>`;
    return `<p>${text}</p>`;
  }).join('');
}

function sheetBodyHtml(artifact: SheetArtifact): string {
  if (!artifact.rows.length) return '<p class="muted">This sheet is empty.</p>';
  const width = Math.max(1, ...artifact.rows.map((row) => row.length));
  const rows = artifact.rows.map((row, r) => {
    const cells = Array.from({ length: width }, (_, c) => {
      const cell = escapeHtml(row[c] ?? '');
      const tag = r === 0 ? 'th' : 'td';
      return `<${tag}>${cell}</${tag}>`;
    }).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
  return `<table><tbody>${rows}</tbody></table>`;
}

function slidesBodyHtml(artifact: SlidesArtifact): string {
  return artifact.slides.map((slide) => {
    const items = slide.bullets.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
    const bullets = slide.bullets.length ? `<ul>${items}</ul>` : '';
    return `<section class="card"><h2>${escapeHtml(slide.title)}</h2>${bullets}</section>`;
  }).join('');
}

function dashboardBodyHtml(artifact: DashboardArtifact): string {
  const metrics = artifact.metrics.map((metric) => {
    const unit = metric.unit ? ` <small>${escapeHtml(metric.unit)}</small>` : '';
    return `<div class="metric"><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(metric.value)}${unit}</strong></div>`;
  }).join('');
  return `<div class="metrics">${metrics}</div>`;
}

export function artifactBodyHtml(artifact: Artifact): string {
  if (artifact.kind === 'doc') return docBodyHtml(artifact);
  if (artifact.kind === 'sheet') return sheetBodyHtml(artifact);
  if (artifact.kind === 'slides') return slidesBodyHtml(artifact);
  return dashboardBodyHtml(artifact);
}

function slugify(value: string, fallback: string): string {
  const slug = value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return slug || fallback;
}

export interface SitePage { file: string; artifact: Artifact }

/** Safe unique file names for a site: only generated slugs, never user-provided paths. */
export function sitePages(artifacts: Artifact[]): SitePage[] {
  const used = new Set<string>(['index.html']);
  return artifacts.map((artifact, index) => {
    const base = slugify(artifact.title, `page-${index + 1}`);
    let file = `${base}.html`;
    let n = 2;
    while (used.has(file)) { file = `${base}-${n}.html`; n += 1; }
    used.add(file);
    return { file, artifact };
  });
}

/** Multi-page static site as a map of safe file names to HTML. index.html links every page. */
export function buildSitePages(site: { title: string; artifacts: Artifact[] }): Record<string, string> {
  const title = escapeHtml(site.title || 'Atlantis site');
  const pages = sitePages(site.artifacts);
  const links = pages.map((page) => `<li><a href="${escapeHtml(page.file)}">${escapeHtml(page.artifact.title)}</a></li>`).join('');
  const nav = pages.length ? `<nav><ul>${links}</ul></nav>` : '<p class="muted">This site has no pages yet.</p>';
  const index = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><title>${title}</title><style>${CSS}</style></head>
<body><main><h1>${title}</h1>${nav}</main></body></html>`;
  const out: Record<string, string> = { 'index.html': index };
  for (const page of pages) {
    const back = '<p><a href="index.html">Back to index</a></p>';
    const pageTitle = `${escapeHtml(page.artifact.title)} · ${title}`;
    out[page.file] = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><title>${pageTitle}</title><style>${CSS}</style></head>
<body><main>${back}<h1>${escapeHtml(page.artifact.title)}</h1>${artifactBodyHtml(page.artifact)}${back}</main></body></html>`;
  }
  return out;
}

/** Single-page site preview with every artifact as a section. */
export function buildSiteHtml(site: { title: string; artifacts: Artifact[] }): string {
  const title = escapeHtml(site.title || 'Atlantis site');
  const sections = site.artifacts.map((artifact) => `<section class="card"><h2>${escapeHtml(artifact.title)}</h2>${artifactBodyHtml(artifact)}</section>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><title>${title}</title><style>${CSS}</style></head>
<body><main><h1>${title}</h1>${sections || '<p class="muted">This site has no pages yet.</p>'}</main></body></html>`;
}
