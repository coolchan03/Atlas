/**
 * A picture of the canvas widget in the app, drawn from the same worked-out design the phone gets, with the live values filled in
 * as they are now. Close to the home-screen widget, not identical: blur, blend modes and picture tints show on the phone only.
 */
import React from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Image as SvgImage, Line, LinearGradient, Path, Polyline, RadialGradient, Rect, Stop, Text as SvgText, TextPath } from 'react-native-svg';
import type { CanvasRender, RenderLayer } from './resolveCanvas';
import type { Fill } from './canvasTypes';
import { arcPath, barBoxes, chartRange, chartValues, linePoints, shapePath, stopColor } from './canvasGeometry';
import { fillLive } from './formula';
import { toNumber, truthy, type FormulaContext } from './values';
import { localFileUri } from '../../utils/resolveDocumentPath';

type Ctx = FormulaContext;

/** The gradient's start and end as fractions of its box: angle 0 runs left to right, 90 top to bottom (as on the phone). */
export function gradientEnds(angle: number): { x1: number; y1: number; x2: number; y2: number } {
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a) / 2;
  const dy = Math.sin(a) / 2;
  const r = (n: number): number => Math.round(n * 1000) / 1000;
  return { x1: r(0.5 - dx), y1: r(0.5 - dy), x2: r(0.5 + dx), y2: r(0.5 + dy) };
}

/** A layer with its live parts worked out now: property formulas applied, null when its visibility formula says hide. */
export function liveLayer(l: RenderLayer, ctx: Ctx): RenderLayer | null {
  if (l.vis && !truthy(fillLive(l.vis, ctx))) return null;
  if (!l.f) return l;
  const out = { ...l } as Record<string, unknown>;
  for (const [key, marker] of Object.entries(l.f)) {
    const v = fillLive(marker, ctx);
    if (key === 'fill.color') { out.fill = { color: v }; continue; }
    const current = out[key];
    if (typeof current === 'number') { try { out[key] = toNumber(v); } catch { /* keep as designed */ } } else out[key] = v;
  }
  return out as unknown as RenderLayer;
}

function Gradient({ id, fill }: { id: string; fill?: Fill }): React.ReactElement | null {
  if (!fill?.gradient) return null;
  const n = fill.gradient.colors.length;
  const stops = fill.gradient.colors.map((c, i) => <Stop key={`${id}-${i}`} offset={n === 1 ? 0 : i / (n - 1)} stopColor={c} />);
  if (fill.gradient.radial) return <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">{stops}</RadialGradient>;
  return <LinearGradient id={id} {...gradientEnds(fill.gradient.angle)}>{stops}</LinearGradient>;
}

const paint = (id: string, fill?: Fill): string => (fill?.gradient ? `url(#${id})` : fill?.color ?? 'none');
const family = (font: string): string => (font === 'mono' ? 'monospace' : font === 'serif' ? 'serif' : 'sans-serif');

function ShapeView({ l, id }: { l: Extract<RenderLayer, { k: 'shape' }>; id: string }): React.ReactElement | null {
  const stroke = { stroke: l.stroke?.color, strokeWidth: l.stroke?.width };
  const fill = paint(id, l.fill);
  switch (l.shape) {
    case 'oval': return <Ellipse cx={l.w / 2} cy={l.h / 2} rx={l.w / 2} ry={l.h / 2} fill={fill} {...stroke} />;
    case 'line': return <Line x1={0} y1={l.h / 2} x2={l.w} y2={l.h / 2} stroke={l.fill.color} strokeWidth={l.h} strokeLinecap="round" />;
    case 'rect': return <Rect width={l.w} height={l.h} rx={l.radius} fill={fill} {...stroke} />;
    case 'arc': {
      const width = l.stroke?.width || 6;
      return <Path d={arcPath(l, { start: l.start, sweep: l.sweep, width })} stroke={fill} strokeWidth={width} fill="none" strokeLinecap="round" />;
    }
    case 'path':
      return <G transform={`scale(${l.w / (l.vw || 1)} ${l.h / (l.vh || 1)})`}><Path d={l.d ?? ''} fill={fill} {...stroke} /></G>;
    default: return <Path d={shapePath(l.shape, l, l)} fill={fill} {...stroke} />;
  }
}

function TextView({ l, ctx, id }: { l: Extract<RenderLayer, { k: 'text' }>; ctx: Ctx; id: string }): React.ReactElement {
  const lines = fillLive(l.text, ctx).split('\n').slice(0, l.lines);
  const anchor = l.align === 'center' ? 'middle' : l.align === 'right' ? 'end' : 'start';
  const x = l.align === 'center' ? l.w / 2 : l.align === 'right' ? l.w : 0;
  const props = {
    fontSize: l.size, fontWeight: l.bold ? 'bold' : 'normal', fontStyle: l.italic ? 'italic' : 'normal', fontFamily: family(l.font), fill: l.color,
    letterSpacing: l.spacing * l.size, ...(l.outline ? { stroke: l.outline.color, strokeWidth: l.outline.width } : {}),
  } as const;
  if (l.curve) {
    const r = Math.max(l.w / 2, (l.w * 180) / (Math.PI * Math.abs(l.curve)));
    const up = l.curve > 0;
    const d = up ? `M0 ${l.h} A${r} ${r} 0 0 1 ${l.w} ${l.h}` : `M0 ${l.size} A${r} ${r} 0 0 0 ${l.w} ${l.size}`;
    return (
      <>
        <Defs><Path id={`${id}-curve`} d={d} /></Defs>
        <SvgText {...props} textAnchor="middle"><TextPath href={`#${id}-curve`} startOffset="50%">{lines[0] ?? ''}</TextPath></SvgText>
      </>
    );
  }
  return (
    <G transform={l.skew ? `skewX(${-l.skew * 30})` : undefined}>
      {lines.map((line, i) => (
        <SvgText key={`${id}-${i}`} x={x} y={l.size * (0.9 + i * 1.2)} textAnchor={anchor} {...props}>{line}</SvgText>
      ))}
    </G>
  );
}

function ProgressView({ l, ctx }: { l: Extract<RenderLayer, { k: 'progress' }>; ctx: Ctx }): React.ReactElement {
  const value = Number(fillLive(l.value, ctx)) || 0;
  const fraction = Math.min(1, Math.max(0, value / (l.max || 1)));
  const color = stopColor(l.stops, value, l.color);
  if (l.style === 'bar') {
    return (
      <>
        <Rect width={l.w} height={l.h} rx={l.h / 2} fill={l.track} />
        {fraction > 0 && <Rect width={l.w * fraction} height={l.h} rx={l.h / 2} fill={color} />}
      </>
    );
  }
  return (
    <>
      <Path d={arcPath(l, { start: l.start, sweep: l.sweep, width: l.thick })} stroke={l.track} strokeWidth={l.thick} fill="none" strokeLinecap="round" />
      {fraction > 0 && <Path d={arcPath(l, { start: l.start, sweep: l.sweep * fraction, width: l.thick })} stroke={color} strokeWidth={l.thick} fill="none" strokeLinecap="round" />}
    </>
  );
}

function ChartView({ l, ctx }: { l: Extract<RenderLayer, { k: 'chart' }>; ctx: Ctx }): React.ReactElement | null {
  const values = chartValues(fillLive(l.values, ctx));
  if (!values.length) return null;
  const range = chartRange(values, fillLive(l.min, ctx), fillLive(l.max, ctx));
  const hl = l.hl === undefined ? -1 : Math.round(Number(fillLive(l.hl, ctx)));
  if (l.style === 'bars') {
    return (
      <>
        {barBoxes(values, l, { gap: l.gap, range }).map((b, i) => (
          <G key={`bar-${i}`}>
            <Rect x={b.x} y={0} width={b.w} height={l.h} rx={Math.min(b.w / 2, 3)} fill={l.track} />
            <Rect x={b.x} y={b.y} width={b.w} height={b.h} rx={Math.min(b.w / 2, 3)} fill={i === hl ? l.hlColor : stopColor(l.stops, values[i], l.color)} />
          </G>
        ))}
      </>
    );
  }
  const pts = linePoints(values, l, { thick: l.thick, range });
  const line = pts.map((p) => p.join(',')).join(' ');
  const peak = Math.max(...values);
  const color = stopColor(l.stops, peak, l.color);
  return (
    <>
      {l.style === 'area' && <Path d={`M0 ${l.h} L${pts.map((p) => p.join(' ')).join(' L')} L${l.w} ${l.h} Z`} fill={color} opacity={0.35} />}
      <Polyline points={line} stroke={color} strokeWidth={l.thick} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      {hl >= 0 && pts[hl] && <Circle cx={pts[hl][0]} cy={pts[hl][1]} r={l.thick * 1.5} fill={l.hlColor} />}
    </>
  );
}

function IconView({ l, ctx }: { l: Extract<RenderLayer, { k: 'icon' }>; ctx: Ctx }): React.ReactElement | null {
  const glyph = l.icon ? l.glyphs?.[fillLive(l.icon, ctx).trim()] : l.glyph;
  if (!glyph) return null;
  const size = Math.min(l.w, l.h);
  return (
    <SvgText x={l.w / 2} y={l.h / 2 + size * 0.35} fontSize={size} fontFamily={l.fontAsset.includes('Feather') ? 'Feather' : 'MaterialIcons'} fill={l.color} textAnchor="middle">
      {String.fromCodePoint(glyph)}
    </SvgText>
  );
}

function Inner({ l, ctx, id }: { l: RenderLayer; ctx: Ctx; id: string }): React.ReactElement | null {
  switch (l.k) {
    case 'shape': return <ShapeView l={l} id={id} />;
    case 'text': return <TextView l={l} ctx={ctx} id={id} />;
    case 'icon': return <IconView l={l} ctx={ctx} />;
    case 'image':
      if (l.path === 'mi:cover') return <Rect width={l.w} height={l.h} rx={l.radius} fill="#55555580" />;
      return <SvgImage width={l.w} height={l.h} href={{ uri: localFileUri(l.path) }} preserveAspectRatio={l.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'} />;
    case 'progress': return <ProgressView l={l} ctx={ctx} />;
    case 'chart': return <ChartView l={l} ctx={ctx} />;
    case 'group': {
      const clip = l.clip !== 'none' ? `${id}-clip` : undefined;
      return (
        <>
          {clip && (
            <Defs>
              <ClipPath id={clip}>{l.clip === 'oval' ? <Ellipse cx={l.w / 2} cy={l.h / 2} rx={l.w / 2} ry={l.h / 2} /> : <Rect width={l.w} height={l.h} rx={l.radius} />}</ClipPath>
            </Defs>
          )}
          <G clipPath={clip ? `url(#${clip})` : undefined}>
            {l.fill && <Rect width={l.w} height={l.h} rx={l.radius} fill={paint(`${id}-fill`, l.fill)} />}
            {l.children.map((child, i) => <LayerView key={`${id}-${i}`} l={child} ctx={ctx} id={`${id}-${i}`} />)}
          </G>
        </>
      );
    }
    default: return null;
  }
}

/** One layer moved to its place, turned and scaled around its middle, with its own gradients. */
function LayerView({ l: raw, ctx, id }: { l: RenderLayer; ctx: Ctx; id: string }): React.ReactElement | null {
  const l = liveLayer(raw, ctx);
  if (!l) return null;
  const mid = `${l.w / 2} ${l.h / 2}`;
  const turn = l.rot ? ` rotate(${l.rot} ${mid})` : '';
  const size = l.sc !== 1 ? ` translate(${mid}) scale(${l.sc}) translate(${-l.w / 2} ${-l.h / 2})` : '';
  const fill = l.k === 'shape' || l.k === 'group' ? l.fill : undefined;
  return (
    <G transform={`translate(${l.x} ${l.y})${turn}${size}`} opacity={l.op}>
      {fill?.gradient && <Defs><Gradient id={l.k === 'group' ? `${id}-fill` : id} fill={fill} /></Defs>}
      <Inner l={l} ctx={ctx} id={id} />
    </G>
  );
}

export const CanvasPreview: React.FC<{ render: CanvasRender; ctx: Ctx; width: number; testID?: string }> = ({ render, ctx, width, testID = 'canvas-preview' }) => {
  const live = { ...ctx, globals: { ...render.globals, ...(ctx.globals ?? {}) } };
  return (
    <Svg width={width} height={(width * render.h) / render.w} viewBox={`0 0 ${render.w} ${render.h}`} testID={testID}>
      <Defs><Gradient id="bg" fill={render.bg} /></Defs>
      <Rect x={0} y={0} width={render.w} height={render.h} rx={render.bg.radius} fill={paint('bg', render.bg)} opacity={render.bg.opacity} />
      {render.layers.map((l, i) => <LayerView key={`${l.name}-${i}`} l={l} ctx={live} id={`layer-${i}`} />)}
    </Svg>
  );
};
