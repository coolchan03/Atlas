/**
 * The tools that let the model design the canvas home-screen widget. canvas_widget_show (reads only) returns the current design
 * and how designs are written, or works a design out without saving it. design_canvas_widget saves one, or goes back to the
 * starting design; the person is asked first, like any change. Permissions for data sources stay with the person, in the widget settings.
 */
import type { ToolDefinition } from '../../services/tools/types';
import { normalizeCanvas, MAX_LAYERS, type CanvasDesign } from './canvasDesign';
import { FUNCTION_HELP } from './formulaFunctions';
import { fillLive } from './formula';
import { CANVAS_SOURCES } from './canvasSources';
import { resolveCanvas, type CanvasRender } from './resolveCanvas';
import { useCanvasWidget } from './canvasStore';
import { TAP_HELP } from './canvasTaps';
import { launchableApps, savedTaskNames } from './canvasApps';
import type { FormulaContext } from './values';

const FORMAT = [
  `A design is JSON: {"name", "width", "height" (canvas units, 50-1000), "background": {"color", "gradient": {"colors": [2-4 hex], "angle"}, "radius", "opacity"}, "tap", "layers": [...]} with up to ${MAX_LAYERS} layers, drawn first to last (later layers on top).`,
  'Every layer has "kind", "name", "x", "y", "w", "h", "rotation" (degrees), "opacity" (0-1), "hidden", "tap".',
  'kind shape: "shape" rect|oval|line, "fill": {"color", "gradient"}, "radius" (rounded corners), "stroke": {"color", "width"}, "shadow": {"color", "blur", "dx", "dy"}.',
  'Every layer may also have "visible": a formula; the layer shows only when it works out to something other than 0, no, false or nothing, for example "$bi(level) < 20$" or "$df(H) >= 18$".',
  'kind text: "text" (formulas between $ signs; emoji and any Unicode symbol draw as they are), "font" sans|serif|mono|condensed|rounded, "fontFile" (absolute .ttf path), "size", "bold", "italic", "color", "align" left|center|right, "maxLines", "shadow".',
  'kind icon: "icon" (a Feather icon name like sun, battery, calendar; or a Material icon name with "set": "material"; or a formula that gives a name, like $src(weather, 6)$ for the weather icon), "color".',
  'kind image: "path" (absolute path of a picture on the phone), "radius", "fit" cover|contain.',
  'kind progress: "style" ring|bar, "value" (a formula like $bi(level)$), "max", "color", "track", "thickness", "start" (ring start angle).',
  'Colors are hex like #1E293B, or a formula that gives one, like $if(bi(level) < 20, #EF4444, #34D399)$.',
  'The widget on the phone is a picture redrawn from the design, so anything that can be drawn can be shown. "tap" is one of:',
  ...TAP_HELP.map((t) => `- ${t}`),
].join('\n');

export const CANVAS_TOOL_SPECS: ToolDefinition[] = [{
  id: 'canvas_widget_show',
  name: 'canvas_widget_show',
  displayName: 'Canvas widget: look',
  description: 'The free-form home-screen widget: shapes, text and emoji, icons, pictures, progress rings and bars placed anywhere, with gradients, rounded corners, layers, fonts, show-when rules, live formulas (time, battery, storage, weather, schedule) and tap actions (web pages, Atlas questions, saved AI tasks, other apps, torch, music, volume, settings pages). show returns the current design and how to write one; check works a design out without saving it; apps lists apps a tap can open. Save with design_canvas_widget.',
  icon: 'layout',
  parameters: {
    action: { type: 'string', description: 'show or check', enum: ['show', 'check'], required: true },
    design: { type: 'string', description: 'For check: the whole design as JSON' },
  },
}, {
  id: 'design_canvas_widget',
  name: 'design_canvas_widget',
  displayName: 'Canvas widget: save',
  description: 'Save a design for the free-form home-screen widget (call canvas_widget_show first for the format), or reset it to the starting design.',
  icon: 'layout',
  parameters: {
    action: { type: 'string', description: 'set or reset', enum: ['set', 'reset'], required: true },
    design: { type: 'string', description: 'For set: the whole design as JSON' },
  },
}];

/** What the formulas came out as now, one line per text and progress layer, so the model can see its design worked. */
export function describeRender(render: CanvasRender, ctx: Pick<FormulaContext, 'now' | 'battery'>): string {
  const lines = render.layers.map((l) => {
    if (l.k === 'text') return `- ${l.name}: "${fillLive(l.text, ctx).replace(/\n/g, ' / ')}"`;
    if (l.k === 'progress') return `- ${l.name}: ${fillLive(l.value, ctx)} of ${l.max}`;
    return `- ${l.name}: ${l.k}`;
  });
  return [`"${render.name}", ${render.w} by ${render.h}, ${render.layers.length} layers drawn:`, ...lines].join('\n');
}

function parse(json: unknown): { design?: CanvasDesign; issues: string[]; error?: string } {
  if (typeof json !== 'string' || !json.trim()) return { issues: [], error: 'Give the design as JSON in "design".' };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch (e) { return { issues: [], error: `The design is not valid JSON: ${e instanceof Error ? e.message : String(e)}` }; }
  const { design, issues } = normalizeCanvas(raw);
  return { design, issues };
}

async function report(design: CanvasDesign, issues: string[], saved: boolean): Promise<string> {
  const { granted } = useCanvasWidget.getState();
  const { render, ctx } = await resolveCanvas(design, new Set(granted));
  const problems = [...issues, ...render.errors];
  return [
    saved ? 'Saved. The home-screen widget redraws now (add the "Atlas canvas" widget to the home screen if it is not placed yet).' : 'Checked, not saved.',
    describeRender(render, ctx),
    problems.length ? `Fix these:\n${problems.map((p) => `- ${p}`).join('\n')}` : 'No problems found.',
  ].join('\n');
}

export async function runCanvasTool(args: Record<string, unknown>): Promise<string> {
  const action = String(args.action ?? 'show');
  const store = useCanvasWidget.getState();
  if (action === 'reset') { store.reset(); return 'The canvas widget is back to the starting design.'; }
  if (action === 'apps') {
    const apps = await launchableApps();
    if (!apps.length) return 'This device cannot list its apps. Use app:<package name> if you know it.';
    return ['Apps a tap can open (use "tap": "app:<package>"):', ...apps.map((a) => `- ${a.label}: app:${a.package}`)].join('\n');
  }
  if (action === 'show') {
    const tasks = savedTaskNames();
    const sources = CANVAS_SOURCES.map((s) => `- ${s.id}: ${s.label}${s.needs.length ? ` (needs: ${s.needs.join(', ')}; allowed: ${s.needs.every((n) => store.granted.includes(n)) ? 'yes' : 'no'})` : ''}`);
    return [FORMAT, 'Formula functions:', ...FUNCTION_HELP.map((h) => `- ${h}`), 'Data sources for src():', ...sources,
      `Saved tasks for run: taps: ${tasks.length ? tasks.join(', ') : 'none yet'}`, 'Current design:', JSON.stringify(store.design)].join('\n');
  }
  if (action !== 'check' && action !== 'set') return 'Use show, check or apps with canvas_widget_show, set or reset with design_canvas_widget.';
  const parsed = parse(args.design);
  if (!parsed.design) return parsed.error ?? 'No design given.';
  if (action === 'set') store.setDesign(parsed.design);
  return report(parsed.design, parsed.issues, action === 'set');
}
