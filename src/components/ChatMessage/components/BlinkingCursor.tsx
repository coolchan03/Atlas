import React, { useEffect } from 'react';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useMotionReduced } from '../../../design/motion';
import { useTheme } from '../../../theme';
import { FONTS } from '../../../constants';

export function BlinkingCursor() {
  const { colors } = useTheme();
  const reducedMotion = useMotionReduced();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reducedMotion) { return; }
    opacity.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 400 }),
        withTiming(1, { duration: 400 }),
      ),
      -1,
      false,
    );

  }, [reducedMotion, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.Text
      testID="streaming-cursor"
      style={[{ color: colors.primary, fontFamily: FONTS.mono, fontWeight: '300' as const }, style]}
    >
      _
    </Animated.Text>
  );
}
