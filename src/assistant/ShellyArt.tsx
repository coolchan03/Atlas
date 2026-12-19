/**
 * Shelly, the Atlantis assistant: a smiling pearl in an orange scallop shell.
 * Pictures are used so she looks the same everywhere. Show her in chat, welcome and
 * empty states only; app icons, top bars and formal screens keep the Atlantis mark.
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

export const SHELLY_NAME = 'Shelly';

export type ShellyVariant = 'mascot' | 'research' | 'coding' | 'learning' | 'planning' | 'celebrate';
export const SHELLY_VARIANTS: ShellyVariant[] = ['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate'];

/** The picture for each pose. `mascot` is the base picture; the others show her at work. */
const ART: Record<ShellyVariant, number> = {
  mascot: require('../assets/shelly/mascot.png'),
  research: require('../assets/shelly/research.png'),
  coding: require('../assets/shelly/coding.png'),
  learning: require('../assets/shelly/learning.png'),
  planning: require('../assets/shelly/planning.png'),
  celebrate: require('../assets/shelly/celebrate.png'),
};

export const ShellyArt: React.FC<{ size?: number; testID?: string; variant?: ShellyVariant }> = ({
  size = 96,
  testID = 'shelly-art',
  variant = 'mascot',
}) => (
  <View accessible accessibilityRole="image" accessibilityLabel={SHELLY_NAME} testID={testID} style={[styles.box, { width: size, height: size }]}>
    <Image source={ART[variant]} style={styles.image} resizeMode="contain" />
  </View>
);

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
});
