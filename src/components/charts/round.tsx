/** Parts of a whole (pie, donut) and scores across several measures (radar). */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../theme';
import { TYPOGRAPHY } from '../../constants';
import { shares } from '../../study/chart';
import { Dot, Label, seriesOf, shared, useSeriesColors, type Draw } from './common';

const slice = (c: { cx: number; cy: number; r: number }, a0: number, a1: number) => {
  const { cx, cy, r } = c;
  const p = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
  return `M ${cx} ${cy} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
};

const Round: React.FC<Parameters<Draw>[0] & { hole: number; testID: string }> = ({ spec, fmt, hole, testID }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  const pct = shares(spec.values);
  const total = spec.values.reduce((s, v) => s + v, 0);
  let angle = -Math.PI / 2;
  return (
    <View testID={testID}>
      <View style={shared.center}>
        <Svg width={160} height={160}>
          {spec.values.map((v, i) => {
            const next = angle + (v / total) * Math.PI * 2;
            const path = slice({ cx: 80, cy: 80, r: 76 }, angle, Math.min(next, angle + Math.PI * 2 - 0.0001));
            angle = next;
            return v > 0 ? <Path key={i} d={path} fill={hues[i % hues.length]} stroke={colors.surface} strokeWidth={2} /> : null;
          })}
          {hole > 0 && <Circle cx={80} cy={80} r={hole} fill={colors.surface} />}
          {hole > 0 && <SvgText x={80} y={85} textAnchor="middle" fill={colors.text} fontSize={TYPOGRAPHY.body.fontSize}>{fmt(total)}</SvgText>}
        </Svg>
      </View>
      {spec.labels.map((label, i) => (
        <View key={i} style={shared.row}>
          <Dot color={hues[i % hues.length]} />
          <Label text={label} />
          <Label tone="textSecondary" text={`${pct[i]}% (${fmt(spec.values[i])})`} />
        </View>
      ))}
    </View>
  );
};

export const Pie: Draw = (props) => <Round {...props} hole={0} testID="chart-pie" />;
export const Donut: Draw = (props) => <Round {...props} hole={46} testID="chart-donut" />;

const SIZE = 220;
const R = 90;

export const Radar: Draw = ({ spec, fmt }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  const all = seriesOf(spec);
  const max = Math.max(...all.flatMap((s) => s.values), 1e-9);
  const at = (i: number, share: number) => {
    const a = -Math.PI / 2 + (i / spec.labels.length) * Math.PI * 2;
    return [SIZE / 2 + R * share * Math.cos(a), SIZE / 2 + R * share * Math.sin(a)];
  };
  const ring = (share: number) => spec.labels.map((_, i) => at(i, share).join(',')).join(' ');
  return (
    <View testID="chart-radar">
      <View style={shared.center}>
        <Svg width={SIZE} height={SIZE}>
          {[0.5, 1].map((share) => <Polygon key={share} points={ring(share)} fill="none" stroke={colors.border} strokeWidth={1} />)}
          {spec.labels.map((_, i) => <Line key={i} x1={SIZE / 2} y1={SIZE / 2} x2={at(i, 1)[0]} y2={at(i, 1)[1]} stroke={colors.border} strokeWidth={1} />)}
          {all.map((s, k) => (
            <Polygon key={s.name || k} points={s.values.map((v, i) => at(i, v / max).join(',')).join(' ')} fill={hues[k % hues.length]} fillOpacity={0.14} stroke={hues[k % hues.length]} strokeWidth={2} />
          ))}
          {spec.labels.map((_, i) => <SvgText key={i} x={at(i, 1.14)[0]} y={at(i, 1.14)[1] + 4} textAnchor="middle" fill={colors.textSecondary} fontSize={TYPOGRAPHY.meta.fontSize}>{String(i + 1)}</SvgText>)}
        </Svg>
      </View>
      {spec.labels.map((label, i) => <Label key={i} tone="textSecondary" text={`${i + 1}. ${label}: ${all.map((s) => fmt(s.values[i])).join(', ')}`} />)}
    </View>
  );
};
