import React from 'react';
import Svg, {Circle, Polyline} from 'react-native-svg';
import {StyleSheet, View, Text} from 'react-native';
import {useTheme} from '../theme';
import type {TrailPoint} from './geometry';
import {projectTrail} from './projection';
import { HUE } from '../design/hues';
import { FONT_SIZE } from '../constants';

export function TrailPreview({points}: {points: TrailPoint[]}) {
  const {colors} = useTheme();
  if (!points.length) return null;
  const path = projectTrail(points);
  const start = path[0]; const end = path[path.length - 1];
  return <View testID="trail-preview" accessible accessibilityLabel="North-up route sketch, green start and colored end">
    <Svg width="100%" height={150} viewBox="0 0 300 150">
      <Polyline points={path.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={colors.primary} strokeWidth={3} strokeLinejoin="round"/>
      <Circle cx={start.x} cy={start.y} r={5} fill={HUE.fern}/>
      <Circle cx={end.x} cy={end.y} r={3} fill={colors.primary}/>
    </Svg>
    <Text style={[styles.caption,{color:colors.textMuted}]}>North up - green: start - route sketch (not a basemap)</Text>
  </View>;
}

const styles=StyleSheet.create({caption:{fontSize: FONT_SIZE.small}});
