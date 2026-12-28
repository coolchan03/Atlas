import { useLatest } from '../hooks/useLatest';
import React, { useEffect } from 'react';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
} from 'react-native-reanimated';
import { useMotionReduced } from '../design/motion';
import { motionDurationFor } from '../theme/polish';
import { useAppStore } from '../stores/appStore';
import { type ViewStyle } from 'react-native';

export interface AnimatedEntryProps {
  index?: number;
  delay?: number;
  staggerMs?: number;
  maxItems?: number;
  from?: ViewStyle;
  animate?: ViewStyle;
  transition?: Record<string, any>;
  /** Change this value to replay the animation (e.g. pass a focus counter) */
  trigger?: number;
  children: React.ReactNode;
}

export function AnimatedEntry({
  index = 0,
  delay,
  staggerMs = 30,
  maxItems = 10,
  from = { opacity: 0, translateY: 12 },
  animate = { opacity: 1, translateY: 0 },
  transition = { type: 'timing' as const, duration: 300 },
  trigger,
  children,
}: AnimatedEntryProps) {
  const motionPref = useAppStore((s) => s.settings?.appearance?.motion);
  const systemReduced = useMotionReduced();
  const opacity = useSharedValue((from as any).opacity ?? 1);
  const translateY = useSharedValue((from as any).translateY ?? 0);

  const computedDelay = delay ?? index * staggerMs;
  const duration = motionDurationFor(motionPref, systemReduced, transition?.duration ?? 300);
  const reducedMotion = duration <= 0;
  const latest = useLatest({ reducedMotion, index, maxItems, from, animate, computedDelay, duration });

  // Runs on mount and whenever `trigger` changes. The latest values are read through a ref, so a new props object each render does not restart it.
  useEffect(() => {
    const { reducedMotion: reduced, index: i, maxItems: max, from: start, animate: end, computedDelay: wait, duration: length } = latest.current;
    if (reduced || i >= max) return;
    // Reset to initial values before animating
    opacity.value = (start as any).opacity ?? 1;
    translateY.value = (start as any).translateY ?? 0;
    const targetOpacity = (end as any).opacity ?? 1;
    const targetTranslateY = (end as any).translateY ?? 0;
    opacity.value = withDelay(wait, withTiming(targetOpacity, { duration: length }));
    translateY.value = withDelay(wait, withTiming(targetTranslateY, { duration: length }));
  }, [trigger, latest, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (reducedMotion || index >= maxItems) {
    return <>{children}</>;
  }

  return (
    <Animated.View style={[animatedStyle, { overflow: 'visible' as const }]}>
      {children}
    </Animated.View>
  );
}
