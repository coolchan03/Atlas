/**
 * Shelly, the Atlantis assistant: a smiling pearl in an orange scallop shell.
 * Pictures are used so she looks the same everywhere. Show her in chat, welcome and
 * empty states, and when a run ends clean; app icons and formal screens keep the Atlantis mark.
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

export const SHELLY_NAME = 'Shelly';

export type ShellyVariant = 'mascot' | 'research' | 'coding' | 'learning' | 'planning' | 'celebrate' | 'review' | 'writing' | 'alert' | 'warning' | 'urgent' | 'approved' | 'settings' | 'desk' | 'sleeping' | 'joyful';
export const SHELLY_VARIANTS: ShellyVariant[] = ['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate', 'review', 'writing', 'alert', 'warning', 'urgent', 'approved', 'settings', 'desk', 'sleeping', 'joyful'];

/** What the chat is doing, so Shelly matches the mode. */
export interface ShellyMode { isCoding?: boolean; research?: boolean; agentId?: string | null }

/** The drawing for a chat mode: coding for the Coder, research for Deep Research, the base pose for any other chat. */
export function shellyVariantFor(mode: ShellyMode): ShellyVariant {
  if (mode.isCoding || mode.agentId === 'coder') return 'coding';
  if (mode.research) return 'research';
  if (mode.agentId === 'writer') return 'writing';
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
  review: require('../assets/shelly/review.png'),
  writing: require('../assets/shelly/writing.png'),
  alert: require('../assets/shelly/alert.png'),
  warning: require('../assets/shelly/warning.png'),
  urgent: require('../assets/shelly/urgent.png'),
  approved: require('../assets/shelly/approved.png'),
  settings: require('../assets/shelly/settings.png'),
  desk: require('../assets/shelly/desk.png'),
  sleeping: require('../assets/shelly/sleeping.png'),
  joyful: require('../assets/shelly/joyful.png'),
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
