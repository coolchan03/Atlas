import React, { useEffect, useRef } from 'react';
import { Animated, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING } from '../../constants';
import { useMotionReduced } from '../../design/motion';

interface PulsatingIconProps {
  onPress: () => void;
}

export const PulsatingIcon: React.FC<PulsatingIconProps> = ({ onPress }) => {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const still = useMotionReduced();

  useEffect(() => {
    if (still) return undefined;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scale, {
            toValue: 1.4,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0.5,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(scale, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [scale, opacity, still]);

  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open Atlantis setup tips"
      accessibilityHint="Shows the remaining setup steps"
      hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
      style={styles.container}
    >
      <Animated.View
        style={[
          styles.dot,
          {
            backgroundColor: colors.error,
            transform: [{ scale }],
            opacity,
          },
        ]}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    marginLeft: SPACING.sm,
    justifyContent: 'center',
    alignItems: 'center',
    width: 20,
    height: 20,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
