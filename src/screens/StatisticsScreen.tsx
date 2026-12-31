/** The Statistics route opens the combined Statistics and Hypothesis Lab on its Regression tab. */
import React from 'react';
import { HypothesisLabScreen } from '../hypothesis/HypothesisLabScreen';

export const StatisticsScreen: React.FC = () => <HypothesisLabScreen initialTab="regression" />;
