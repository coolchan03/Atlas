/**
 * A picture of the canvas widget in the app, drawn from the same worked-out design the phone gets, with the live values filled
 * in as they are now. Close to the home-screen widget, not identical: text wraps on new lines only, and pictures have square corners.
 */
import React from 'react';
import Svg, { Circle, Defs, Ellipse, G, Image as SvgImage, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { CanvasRender, RenderLayer } from './resolveCanvas';
import type { Fill } from './canvasDesign';
import { fillLive } from './formula';
import type { FormulaContext } from './values';

type Live = Pick<FormulaContext, 'now' | 'battery'>;

/** The gradient's start and end as fractions of its box: angle 0 runs left to right, 90 top to bottom (as on the phone). */
export function gradientEnds(angle: number): { x1: number; y1: number; x2: number; y2: number } {
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a) / 2;
  const dy = Math.sin(a) / 2;
  const r = (n: number): number => Math.round(n * 1000) / 1000;
  return { x1: r(0.5 - dx), y1: r(0.5 - dy), x2: r(0.5 + dx), y2: r(0.5 + dy) };
}

function Gradient({ id, fill }: { id: string; fill: Fill }): React.ReactElement | null {
  if (!fill.gradient) return null;
  const ends = gradientEnds(fill.gradient.angle);
  const n = fill.gradient.colors.length;
  return (
    <LinearGradient id={id} {...ends}>
      {fill.gradient.colors.map((c, i) => <Stop key={`${id}-${i}`} offset={n === 1 ? 0 : i / (n - 1)} stopColor={c} />)}
    </LinearGradient>
  );
}

const paint = (id: string, fill: Fill): string => (fill.gradient ? `url(#${id})` : fill.color);

function TextLayer({ l, live }: { l: Extract<RenderLayer, { k: 'text' }>; live: Live }): React.ReactElement {
  const lines = fillLive(l.text, live).split('\n').slice(0, l.lines);
  const anchor = l.align === 'center' ? 'middle' : l.align === 'right' ? 'end' : 'start';
  const x = l.align === 'center' ? l.x + l.w / 2 : l.align === 'right' ? l.x + l.w : l.x;
  const family = l.font === 'mono' ? 'monospace' : l.font === 'serif' ? 'serif' : 'sans-serif';
  return (
    <>
      {lines.map((line, i) => (
        <SvgText key={`${l.name}-${i}`} x={x} y={l.y + l.size * (0.9 + i * 1.2)} fontSize={l.size} fontWeight={l.bold ? 'bold' : 'normal'}
          fontStyle={l.italic ? 'italic' : 'normal'} fontFamily={family} fill={l.color} textAnchor={anchor}>{line}</SvgText>
      ))}
    </>
  );
}

function Progress({ l, live }: { l: Extract<RenderLayer, { k: 'progress' }>; live: Live }): React.ReactElement {
  const fraction = Math.min(1, Math.max(0, (Number(fillLive(l.value, live)) || 0) / l.max));
  if (l.style === 'bar') {
    return (
      <>
        <Rect x={l.x} y={l.y} width={l.w} height={l.h} rx={l.h / 2} fill={l.track} />
        {fraction > 0 && <Rect x={l.x} y={l.y} width={l.w * fraction} height={l.h} rx={l.h / 2} fill={l.color} />}
      </>
    );
  }
  const r = Math.min(l.w, l.h) / 2 - l.thick / 2;
  const cx = l.x + l.w / 2;
  const cy = l.y + l.h / 2;
  const around = 2 * Math.PI * r;
  return (
    <>
      <Circle cx={cx} cy={cy} r={r} stroke={l.track} strokeWidth={l.thick} fill="none" />
      {fraction > 0 && (
        <Circle cx={cx} cy={cy} r={r} stroke={l.color} strokeWidth={l.thick} fill="none" strokeLinecap="round"
          strokeDasharray={`${around * fraction} ${around}`} transform={`rotate(${l.start} ${cx} ${cy})`} />
      )}
    </>
  );
}

function LayerView({ l, i, live }: { l: RenderLayer; i: number; live: Live }): React.ReactElement | null {
  const id = `layer-${i}`;
  switch (l.k) {
    case 'shape':
      if (l.shape === 'oval') return <Ellipse cx={l.x + l.w / 2} cy={l.y + l.h / 2} rx={l.w / 2} ry={l.h / 2} fill={paint(id, l.fill)} stroke={l.stroke?.color} strokeWidth={l.stroke?.width} />;
      if (l.shape === 'line') return <Line x1={l.x} y1={l.y + l.h / 2} x2={l.x + l.w} y2={l.y + l.h / 2} stroke={l.fill.color} strokeWidth={l.h} strokeLinecap="round" />;
      return <Rect x={l.x} y={l.y} width={l.w} height={l.h} rx={l.radius} fill={paint(id, l.fill)} stroke={l.stroke?.color} strokeWidth={l.stroke?.width} />;
    case 'text': return <TextLayer l={l} live={live} />;
    case 'icon': {
      const size = Math.min(l.w, l.h);
      return (
        <SvgText x={l.x + l.w / 2} y={l.y + l.h / 2 + size * 0.35} fontSize={size} fontFamily={l.fontAsset.includes('Feather') ? 'Feather' : 'MaterialIcons'}
          fill={l.color} textAnchor="middle">{String.fromCodePoint(l.glyph)}</SvgText>
      );
    }
    case 'image':
      return <SvgImage x={l.x} y={l.y} width={l.w} height={l.h} href={{ uri: `file://${l.path}` }} preserveAspectRatio={l.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'} />;
    case 'progress': return <Progress l={l} live={live} />;
    default: return null;
  }
}

export const CanvasPreview: React.FC<{ render: CanvasRender; live: Live; width: number }> = ({ render, live, width }) => (
  <Svg width={width} height={(width * render.h) / render.w} viewBox={`0 0 ${render.w} ${render.h}`} testID="canvas-preview">
    <Defs>
      <Gradient id="bg" fill={render.bg} />
      {render.layers.map((l, i) => (l.k === 'shape' ? <Gradient key={`g-${i}`} id={`layer-${i}`} fill={l.fill} /> : null))}
    </Defs>
    <Rect x={0} y={0} width={render.w} height={render.h} rx={render.bg.radius} fill={paint('bg', render.bg)} opacity={render.bg.opacity} />
    {render.layers.map((l, i) => (
      <G key={`${l.name}-${i}`} opacity={l.op} transform={l.rot ? `rotate(${l.rot} ${l.x + l.w / 2} ${l.y + l.h / 2})` : undefined}>
        <LayerView l={l} i={i} live={live} />
      </G>
    ))}
  </Svg>
);
