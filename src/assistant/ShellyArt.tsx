/**
 * Shelly, the Atlantis assistant: a smiling pearl in an orange scallop shell.
 * Pictures are used so she looks the same everywhere. Show her in chat, welcome and
 * empty states, and when a run ends clean; app icons and formal screens keep the Atlantis mark.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { ShellyStateId } from '../design/shellyStates';
import { useMotionReduced } from '../design/motion';
import { resolveShellyArt, useCharacterPrefs, type CharacterSizeClass } from '../characters';
import type { ShellyVariant } from '../characters/shellyVariants';

export { SHELLY_NAME, SHELLY_VARIANTS } from '../characters/shellyVariants';
export type { ShellyVariant } from '../characters/shellyVariants';

/** What the chat is doing, so Shelly matches the mode. */
export interface ShellyMode { isCoding?: boolean; research?: boolean; agentId?: string | null }

/** The drawing for a chat mode: coding for the Coder, research for Deep Research, the base pose for any other chat. */
export function shellyVariantFor(mode: ShellyMode): ShellyVariant {
  if (mode.isCoding || mode.agentId === 'coder') return 'coding';
  if (mode.research) return 'research';
  if (mode.agentId === 'writer') return 'writing';
  return 'mascot';
}

interface ShellyArtProps {
  size?: number;
  testID?: string;
  variant?: ShellyVariant;
  /** One of the 18 Shelly states. Text and art then agree on what she is doing. */
  state?: ShellyStateId;
  /** Forces a size class; otherwise it follows size. */
  sizeClass?: CharacterSizeClass;
  decorative?: boolean;
}

/** `decorative` hides the picture from screen readers, for a small avatar beside a reply that already names the speaker. */
export const ShellyArt: React.FC<ShellyArtProps> = ({
  size = 96,
  testID = 'shelly-art',
  variant,
  state,
  sizeClass,
  decorative = false,
}) => {
  const prefs = useCharacterPrefs();
  const still = useMotionReduced();
  const resolved = resolveShellyArt({
    variant,
    state,
    requestedSize: size,
    sizeClass,
    mode: prefs.mode,
    mascotVisible: prefs.mascotVisible,
  });
  const opacity = useRef(new Animated.Value(1)).current;
  const motionKey = `${resolved.variant}:${resolved.state ?? ''}`;
  const previousKey = useRef(motionKey);

  useEffect(() => {
    if (previousKey.current === motionKey) return undefined;
    previousKey.current = motionKey;
    if (!prefs.motionEnabled || still) {
      opacity.setValue(1);
      return undefined;
    }
    opacity.setValue(0.6);
    const fade = Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [motionKey, prefs.motionEnabled, still, opacity]);

  if (prefs.mascotMode === 'hidden') return null;
  return (
    <View
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : resolved.accessibilityLabel}
      testID={testID}
      style={[styles.box, { width: size, height: size }]}
    >
      <Animated.Image
        source={resolved.source}
        style={[styles.image, { opacity, transform: [{ scale: resolved.scale }] }]}
        resizeMode="contain"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
});
