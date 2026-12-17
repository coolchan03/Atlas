/**
 * Applies the person's motion choice (Appearance: device, reduced or full) to every reanimated animation in the app at
 * once. Plain Animated loops and sheets check useMotionReduced themselves.
 */
import React from 'react';
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import { useAppStore } from '../stores/appStore';

export const AppReducedMotion: React.FC = () => {
  const pref = useAppStore((s) => s.settings?.appearance?.motion);
  // Test doubles of reanimated may leave these out; then there is nothing to configure.
  if (!ReducedMotionConfig || !ReduceMotion) return null;
  const mode = pref === 'reduced' ? ReduceMotion.Always : pref === 'full' ? ReduceMotion.Never : ReduceMotion.System;
  return <ReducedMotionConfig mode={mode} />;
};
