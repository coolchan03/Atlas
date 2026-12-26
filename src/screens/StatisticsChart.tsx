/** Compatibility wrapper for the older regression chart import. New code uses AnalysisChartView. */
import React from 'react';
import { AnalysisChartView } from '../components/AnalysisChart';
import type { ChartPoint } from '../statistics/types';

interface Props {
  title: string;
  testID: string;
  points: ChartPoint[];
  highlight?: boolean[];
  xLabel: string;
  yLabel: string;
}

/** Scatter chart with tap and arrow selection. */
export const StatisticsChart: React.FC<Props> = ({ title, testID, points, highlight = [], xLabel, yLabel }) => (
  <AnalysisChartView chart={{ type: 'scatter', testID, title, points, highlight, xLabel, yLabel }} />
);
