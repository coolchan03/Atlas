/**
 * A short, purposeful spring reveal for desktop surfaces that appear beside existing work (a docked panel,
 * a pane opened beside the chat). It animates opacity only, so layout, reading order and keyboard focus
 * never move. With reduced motion the children render directly with no animation at all.
 */
import React, { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useMotionReduced } from '../design/motion';
import { MOTION } from '../design/tokens';

export const SpringReveal: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }> = ({ children, style, testID }) => {
  const reduced = useMotionReduced();
  const opacity = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      opacity.value = 1;
      return;
    }
    opacity.value = withSpring(1, MOTION.spring);
  }, [opacity, reduced]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (reduced) {
    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <Animated.View style={[styles.fill, animated, style]} testID={testID}>
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  fill: { flexShrink: 1 },
});
