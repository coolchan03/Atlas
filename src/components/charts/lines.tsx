/** Change over time (line and area) and two measures against each other (scatter). */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline } from 'react-native-svg';
import { useTheme } from '../../theme';
import { LISTED, Label, seriesOf, shared, useSeriesColors, type Draw } from './common';

const W = 300;
const H = 150;
const PAD = 8;

/** Lines over the labels, one per series, scaled between the lowest and highest value, with zero drawn when it is in range. */
const Plot: React.FC<Parameters<Draw>[0] & { filled: boolean; testID: string }> = ({ spec, fmt, filled, testID }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  const all = seriesOf(spec);
  const nums = all.flatMap((s) => s.values);
  const lo = Math.min(...nums, 0);
  // Small values (0.2 to 0.4) keep their own scale; only a flat line gets a range of 1, so it is drawn at all.
  const top = Math.max(...nums, lo);
  const hi = top > lo ? top : lo + 1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, spec.labels.length - 1);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD);
  return (
    <View testID={testID}>
      <Label tone="textMuted" text={fmt(hi)} />
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {lo < 0 && <Line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke={colors.border} strokeWidth={1} />}
        {all.map((s, k) => {
          const hue = hues[k % hues.length];
          const points = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
          return (
            <React.Fragment key={s.name || k}>
              {filled && <Polygon points={`${x(0)},${y(Math.max(lo, 0))} ${points} ${x(s.values.length - 1)},${y(Math.max(lo, 0))}`} fill={hue} fillOpacity={0.18} />}
              <Polyline points={points} fill="none" stroke={hue} strokeWidth={2} />
              {s.values.map((v, i) => <Circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={hue} />)}
            </React.Fragment>
          );
        })}
      </Svg>
      <Label tone="textMuted" text={fmt(lo)} />
      <View style={shared.between}>
        <Label tone="textSecondary" text={spec.labels[0]} />
        <Label tone="textSecondary" text={spec.labels[spec.labels.length - 1]} />
      </View>
      {spec.labels.length <= LISTED && spec.labels.map((label, i) => <Label key={i} tone="textSecondary" text={`${label}: ${all.map((s) => fmt(s.values[i])).join(', ')}`} />)}
    </View>
  );
};

export const Lines: Draw = (props) => <Plot {...props} filled={false} testID="chart-line" />;
export const Area: Draw = (props) => <Plot {...props} filled testID="chart-area" />;

/** A spread of values mapped onto the drawing, with a little room at each end. */
const scale = (values: number[], size: number) => {
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  return { lo, hi: lo + span, at: (v: number) => PAD + ((v - lo) / span) * (size - 2 * PAD) };
};

export const Scatter: Draw = ({ spec, fmt }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  const points = spec.points ?? [];
  const xs = scale(points.map((p) => p[0]), W);
  const ys = scale(points.map((p) => p[1]), H);
  const [xName, yName] = spec.axes ?? ['x', 'y'];
  const bare = (v: number) => String(Math.round(v * 100) / 100);
  return (
    <View testID="chart-scatter">
      <Label tone="textMuted" text={`${yName}: up to ${fmt(ys.hi)}`} />
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={0} x2={W} y1={H} y2={H} stroke={colors.border} strokeWidth={1} />
        <Line x1={0} x2={0} y1={0} y2={H} stroke={colors.border} strokeWidth={1} />
        {points.map((p, i) => <Circle key={i} cx={xs.at(p[0])} cy={H - ys.at(p[1])} r={4} fill={hues[0]} stroke={colors.surface} strokeWidth={1} />)}
      </Svg>
      <View style={shared.between}>
        <Label tone="textSecondary" text={bare(xs.lo)} />
        <Label tone="textMuted" text={xName} />
        <Label tone="textSecondary" text={bare(xs.hi)} />
      </View>
      <Label tone="textMuted" text={`${yName} from ${fmt(ys.lo)}. ${points.length} points; open Numbers to read each one.`} />
    </View>
  );
};
