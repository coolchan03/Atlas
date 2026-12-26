/**
 * The tools that let the model design the canvas home-screen widget. canvas_widget_show (reads only) returns the current design
 * and how designs are written, or works a design out without saving it. design_canvas_widget saves one, or goes back to the
 * starting design; the person is asked first, like any change. Permissions for data sources stay with the person, in the widget settings.
 */
import type { ToolDefinition } from '../../services/tools/types';
import { normalizeCanvas, MAX_LAYERS, type CanvasDesign } from './canvasDesign';
import { FUNCTION_HELP, fillLive } from './formula';
import { CANVAS_SOURCES } from './canvasSources';
import { resolveCanvas, type CanvasRender } from './resolveCanvas';
import { useCanvasWidget } from './canvasStore';
import { useCanvasLibrary } from './canvasLibrary';
import { TAP_HELP } from './canvasTaps';
import { launchableApps, savedTaskNames } from './canvasApps';
import type { FormulaContext } from './values';

const FORMAT = [
  `A design is JSON: {"name", "width", "height" (canvas units, 50-1000), "background": {"color", "gradient": {"colors": [2-4 hex], "angle", "radial"}, "radius", "opacity"}, "tap", "globals": [...], "layers": [...]} with up to ${MAX_LAYERS} top layers, drawn first to last (later layers on top).`,
  'Every layer has "kind", "name", "x", "y", "w", "h", "rotation" (degrees), "scale" (1 as drawn), "opacity" (0-1), "blur" (0-25), "blend" normal|multiply|screen|overlay|darken|lighten|add|difference, "hidden", "tap".',
  'Every layer may have "visible": a formula; the layer shows only when it works out to something other than 0, no, false or nothing, like "$bi(level) < 20$" or "$gv(page) = 2$".',
  'Every layer may have "f": formulas for any of its properties by name, like {"x": "$gv(slide) * 40$", "color": "$if(wi(uv) >= 8, #EF4444, #FACC15)$", "opacity": "$if(mi(state) = playing, 1, 0.3)$"}.',
  'kind shape: "shape" rect|oval|line|triangle|polygon|star|arc|crescent|path, "fill": {"color", "gradient"}, "radius" (rect corners), "stroke": {"color", "width"}, "shadow": {"color", "blur", "dx", "dy"}, "sides" (polygon corners or star points, 3-12), "inner" (star depth 0.1-0.9), "start" and "sweep" (arc degrees from 3 o\'clock, its thickness is the stroke width), "cut" (crescent, how much stays lit, 0.05-0.95), "d" with "vw" and "vh" (an SVG path in a vw by vh box).',
  'kind text: "text" (formulas between $ signs; emoji and any Unicode symbol draw as they are), "font" sans|serif|mono|condensed|rounded, "fontFile" (absolute .ttf path), "size", "bold", "italic", "color", "align" left|center|right, "maxLines", "shadow", "outline": {"color", "width"}, "curve" (degrees of a circle to bend along, negative bends down), "skew" (-1 to 1), "spacing" (extra ems between letters).',
  'kind icon: "icon" (a Feather icon name like sun, battery, calendar; or a Material icon name with "set": "material"; or a formula that gives a name, like $if(mi(state) = playing, pause, play)$), "color", "shadow".',
  'kind image: "path" (absolute path of a picture on the phone, or mi:cover for the cover of what is playing), "radius", "fit" cover|contain, "tint" (a color), "sat" (0 grey, 1 as is, 2 extra color).',
  'kind progress: "style" ring|bar, "value" (a formula like $bi(level)$), "max", "color", "track", "thickness", "start" (ring start angle), "sweep" (ring length in degrees), "stops": [{"at", "color"}] (colors from a value up).',
  'kind chart: "style" bars|line|area, "values" (a formula giving numbers separated by commas, like $wd(uv, list)$), "min" and "max" ("auto" or numbers), "color", "stops" (bar colors from a value up), "track" (behind each bar), "thickness" (line width), "gap" (the empty share of each bar slot, 0 to 0.9), "hl" (a formula giving which value to mark, from 0, like $wd(uv, hour)$) with "hlColor".',
  'kind group: "children": [layers placed inside the group\'s box], "layout" free|row|column, "gap", "clip" none|rect|oval, "radius", "fill". Groups can hold groups, 4 deep.',
  'kind series: one "item" layer repeated "count" times (a formula), copy n moved n * "dx" right and n * "dy" down, wrapping into rows after "cols"; inside, sx(index) is the copy number from 0 and sx(count) how many. Good for calendars, forecast rows and dots.',
  '"globals": up to 12 values taps can change, [{"name", "kind" switch|list|text|number, "value", "options" (for list)}]. Read them with gv(name); change them with toggle:, cycle: and set: taps. Use them for pages, expanding panels and themes.',
  'Colors are hex like #1E293B or #801E293B (with see-through), or a formula that gives one, like $if(bi(level) < 20, #EF4444, #34D399)$.',
  'The widget on the phone is a picture redrawn from the design, so anything that can be drawn can be shown. "tap" is one of:',
  ...TAP_HELP.map((t) => `- ${t}`),
].join('\n');

export const CANVAS_TOOL_SPECS: ToolDefinition[] = [{
  id: 'canvas_widget_show',
  name: 'canvas_widget_show',
  displayName: 'Canvas widget: look',
  description: 'The free-form home-screen widget: shapes (stars, arcs, polygons, SVG paths), text with curves and outlines, emoji, icons, pictures, progress rings, charts, groups and repeated series placed anywhere, with gradients, shadows, blur, blend modes, show-when rules, formulas on any property, switches and pages, live values (time, sun and moon, battery, phone state, network, music, notifications, weather by hour, calendar, web pages and feeds) and tap actions (web pages, links into apps, Atlantis questions, saved AI tasks, the news, other apps, music, volume, switches, update now, settings pages). show returns the current design and how to write one; check works a design out without saving it; apps lists apps a tap can open. Save with design_canvas_widget.',
  icon: 'layout',
  parameters: {
    action: { type: 'string', description: 'show or check', enum: ['show', 'check'], required: true },
    design: { type: 'string', description: 'For check: the whole design as JSON' },
  },
}, {
  id: 'design_canvas_widget',
  name: 'design_canvas_widget',
  displayName: 'Canvas widget: save',
  description: 'Save a design for the free-form home-screen widget (call canvas_widget_show first for the format) and keep it as a named layout in the widget library for preview and editing, or reset it to the starting design.',
  icon: 'layout',
  parameters: {
    action: { type: 'string', description: 'set or reset', enum: ['set', 'reset'], required: true },
    design: { type: 'string', description: 'For set: the whole design as JSON' },
    name: { type: 'string', description: 'For set: optional layout name to save under in the widget library; uses the design name when left out' },
  },
}];

/** What the formulas came out as now, one line per text and progress layer, so the model can see its design worked. */
export function describeRender(render: CanvasRender, ctx: FormulaContext): string {
  const live = { ...ctx, globals: { ...render.globals, ...(ctx.globals ?? {}) } };
  const lines = render.layers.map((l) => {
    if (l.k === 'text') return `- ${l.name}: "${fillLive(l.text, live).replace(/\n/g, ' / ')}"`;
    if (l.k === 'progress') return `- ${l.name}: ${fillLive(l.value, live)} of ${l.max}`;
    if (l.k === 'chart') return `- ${l.name}: ${l.style} chart of ${fillLive(l.values, live) || 'no values'}`;
    if (l.k === 'group') return `- ${l.name}: group of ${l.children.length}`;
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
    saved ? 'Saved. The home-screen widget redraws now (add the "Atlantis canvas" widget to the home screen if it is not placed yet).' : 'Checked, not saved.',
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
  if (action === 'set') {
    store.setDesign(parsed.design);
    // A widget the model made is kept as a saved layout too, so the person can preview and edit it later in Widget Studio.
    const rawName = typeof args.name === 'string' && args.name.trim() ? args.name : parsed.design.name;
    const clean = rawName.replace(/\s+/g, ' ').trim().slice(0, 40);
    const problem = useCanvasLibrary.getState().save(clean, parsed.design);
    const text = await report(parsed.design, parsed.issues, true);
    return problem ? `${text}\nCould not save the layout: ${problem}` : `${text}\nSaved in your widgets as "${clean}".`;
  }
  return report(parsed.design, parsed.issues, false);
}
