/**
 * Shelly: a smiling pearl in an orange scallop shell, and the face of the app.
 * Pictures are used so she looks the same everywhere: the launcher icon, welcome and
 * home screens, chat and empty states, and when a run ends clean.
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SHELLY_NAME } from './shellyIdentity';

export { SHELLY_NAME };

export type ShellyVariant = 'mascot' | 'research' | 'coding' | 'learning' | 'planning' | 'celebrate';
export const SHELLY_VARIANTS: ShellyVariant[] = ['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate'];

/** What the chat is doing, so Shelly matches the mode. */
export interface ShellyMode { isCoding?: boolean; research?: boolean; agentId?: string | null }

/** The drawing for a chat mode: coding for the Coder, research for Deep Research, the base pose for any other chat. */
export function shellyVariantFor(mode: ShellyMode): ShellyVariant {
  if (mode.isCoding || mode.agentId === 'coder') return 'coding';
  if (mode.research) return 'research';
  return 'mascot';
}

/** The picture for each pose. `mascot` is the base picture; the others show her at work. */
const ART: Record<ShellyVariant, number> = {
  mascot: require('../assets/shelly/mascot.png'),
  research: require('../assets/shelly/research.png'),
  coding: require('../assets/shelly/coding.png'),
  learning: require('../assets/shelly/learning.png'),
  planning: require('../assets/shelly/planning.png'),
  celebrate: require('../assets/shelly/celebrate.png'),
};

/** `decorative` hides the picture from screen readers, for a small avatar beside a reply that already names the speaker. */
export const ShellyArt: React.FC<{ size?: number; testID?: string; variant?: ShellyVariant; decorative?: boolean }> = ({
  size = 96,
  testID = 'shelly-art',
  variant = 'mascot',
  decorative = false,
}) => (
  <View
    accessible={!decorative}
    accessibilityRole={decorative ? undefined : 'image'}
    accessibilityLabel={decorative ? undefined : SHELLY_NAME}
    testID={testID}
    style={[styles.box, { width: size, height: size }]}
  >
    <Image source={ART[variant]} style={styles.image} resizeMode="contain" />
  </View>
);

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
});
