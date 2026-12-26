/** Static portrait with a short opacity crossfade when the guide's mood or character changes. */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { portraitFor } from './engine';
import type { VisualNovelCharacter } from './types';

interface Props {
  character: VisualNovelCharacter;
  mood: string;
  compact?: boolean;
  testID?: string;
}

export const VisualNovelPortrait: React.FC<Props> = ({ character, mood, compact = false, testID = 'vn-portrait' }) => {
  const { colors } = useTheme();
  const portrait = portraitFor(character, mood);
  const opacity = useRef(new Animated.Value(1)).current;
  const lastImage = useRef<number>(portrait.image);

  useEffect(() => {
    if (lastImage.current === portrait.image) return;
    lastImage.current = portrait.image;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [portrait.image, opacity]);

  return (
    <View style={[styles.frame, compact ? styles.compact : styles.hero, { backgroundColor: colors.surfaceLight, borderColor: colors.border }]}>
      <Animated.Image
        source={portrait.image}
        style={[styles.image, { opacity }]}
        resizeMode="contain"
        accessibilityLabel={`${character.name}, ${portrait.label}`}
        accessibilityRole="image"
        testID={testID}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  hero: { width: 156, height: 184 },
  compact: { width: 76, height: 86, borderRadius: 10 },
  image: { width: '100%', height: '100%' },
});
