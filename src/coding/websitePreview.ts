/**
 * The website verification and preview workflow for Coding Mode.
 * It builds one protected page from the site files, checks their structure, loads the page in the local sandbox for
 * runtime errors and visible text, and opens the real result in the in-app preview. When no sandbox is attached, the
 * result says plainly that the runtime check did not run.
 */
import { codeSandbox } from '../services/sandbox/codeSandbox';
import type { SandboxControlReport } from '../services/sandbox/sandboxPage';
import { openSafePreview } from './openSafePreview';
import { buildSitePreview, boundSiteError, extractVisibleText, siteProblems, type SiteFile, type SitePreviewBuild } from './sitePreview';

export type SiteCheckStatus = 'verified' | 'static-only' | 'failed';

export interface SiteCheckResult {
  status: SiteCheckStatus;
  ok: boolean;
  entryPath: string | null;
  document: string | null;
  visibleText: string;
  problems: string[];
  checkedBy: 'sandbox' | 'static';
  previewAvailable: boolean;
  message: string;
  built: SitePreviewBuild;
  /** What happened when the page check pressed or changed each visible control. */
  controls?: SandboxControlReport;
}

export interface PreviewOpenResult {
  where: 'beside' | 'fullScreen' | 'none';
  title: string;
  opened: boolean;
}

const siteTitle = (files: SiteFile[], entryPath: string | null): string => {
  const entry = files.find((f) => f.path.replace(/\\/g, '/').toLowerCase() === (entryPath ?? '').toLowerCase());
  const title = entry ? /<title\b[^>]*>([^<]{1,80})<\/title>/i.exec(entry.content)?.[1]?.trim() : '';
  return title || entryPath?.split('/').pop() || 'Website preview';
};

/** Checks the site files. Runtime errors come from the real page sandbox when it is attached. */
// eslint-disable-next-line complexity -- verifies HTML, assets, links and optional sandbox errors in one flow.
export async function verifyWebsiteFiles(files: SiteFile[], preferredEntry?: string): Promise<SiteCheckResult> {
  const built = buildSitePreview(files, preferredEntry);
  if (!built.document || !built.entryPath) {
    const message = built.error ?? 'No HTML page was found.';
    return {
      status: 'failed', ok: false, entryPath: built.entryPath, document: null, visibleText: '',
      problems: [message], checkedBy: 'static', previewAvailable: false, message, built,
    };
  }
  const problems = siteProblems(files, built.entryPath);
  let visibleText = extractVisibleText(built.document);
  let checkedBy: 'sandbox' | 'static' = 'static';
  let previewAvailable = false;
  let controls: SandboxControlReport | undefined;
  if (codeSandbox.isAttached()) {
    previewAvailable = true;
    checkedBy = 'sandbox';
    try {
      // Exercise the page's controls like a person would, so a button, switch or lever that does nothing is found.
      const result = await codeSandbox.checkPage(built.document, { exerciseControls: true });
      controls = result.controls;
      if (result.output) visibleText = extractVisibleText(result.output);
      if (!result.ok) {
        const detail = boundSiteError(result.error || 'The page reported an error while loading.');
        problems.push(detail);
      }
      if (controls?.inactive.length) {
        for (const name of controls.inactive.slice(0, 6)) {
          problems.push(`The control "${name}" did nothing visible when pressed or changed.`);
        }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // A Stop from the person stops the run now. Do not send a fix request to the model or report a page error.
      if (/person stopped the agent|run was cancelled/i.test(reason)) throw error;
      previewAvailable = false;
      checkedBy = 'static';
      problems.push(`The runtime page check could not run: ${reason}`);
    }
  }
  if (!visibleText && !problems.length) problems.push('The page loaded, but it has no visible text. Check the HTML and scripts.');
  const unique = [...new Set(problems)].slice(0, 8);
  const ok = unique.length === 0;
  let status: SiteCheckStatus;
  if (!ok) status = 'failed';
  else status = checkedBy === 'sandbox' ? 'verified' : 'static-only';
  const controlLine = controls && controls.total > 0
    ? ` Controls checked: ${controls.exercised} of ${controls.total}${controls.inactive.length ? `, ${controls.inactive.length} with no visible change` : ', all changed the page'}.`
    : '';
  const message = ok
    ? checkedBy === 'sandbox'
      ? `Preview checked with no page errors.${controlLine} Visible text: "${visibleText.slice(0, 160)}${visibleText.length > 160 ? '...' : ''}"`
      : `The files passed the structure check and the preview is ready. The runtime page check was not available, so no script errors were checked.`
    : `The website check found problems:\n${boundSiteError(unique.map((p) => `- ${p}`).join('\n'))}`;
  return {
    status, ok, entryPath: built.entryPath, document: built.document, visibleText, problems: unique,
    checkedBy, previewAvailable, message, built, ...(controls ? { controls } : {}),
  };
}

/** Opens the rendered site in the app preview: beside the chat on wide screens, or full screen. */
export function openSitePreview(files: SiteFile[], options: { preferredEntry?: string; title?: string; path?: string } = {}): PreviewOpenResult & { built: SitePreviewBuild } {
  const built = buildSitePreview(files, options.preferredEntry);
  const title = options.title?.trim() || siteTitle(files, built.entryPath);
  if (!built.document || !built.entryPath) return { where: 'none', title, opened: false, built };
  let where: 'beside' | 'fullScreen' | 'none' = 'none';
  try {
    where = openSafePreview({ path: options.path || built.entryPath, language: 'html', code: built.document, title, allowScripts: true });
  } catch {
    where = 'none';
  }
  return { where, title, opened: where !== 'none', built };
}

/** One short line for the chat about where the preview opened. */
export function previewOpenLine(result: PreviewOpenResult): string {
  if (result.where === 'beside') return `The preview "${result.title}" is open beside the chat.`;
  if (result.where === 'fullScreen') return `The preview "${result.title}" is open.`;
  return 'The files are saved, but the in-app preview could not open. Open the HTML file from Files.';
}
