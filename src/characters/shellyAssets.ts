/** Static sources for Shelly size classes. Every path is a literal require so Metro bundles every picture. */
import type { ImageSourcePropType } from 'react-native';
import type { ShellyVariant } from './shellyVariants';
import type { CharacterSizeClass } from './types';

type ShellyVariantSources = Record<CharacterSizeClass, ImageSourcePropType>;

export const SHELLY_VARIANT_SOURCES: Record<ShellyVariant, ShellyVariantSources> = {
  mascot: {
    tiny: require('../assets/shelly/tiny/mascot.png'),
    card: require('../assets/shelly/card/mascot.png'),
    hero: require('../assets/shelly/mascot.png'),
  },
  research: {
    tiny: require('../assets/shelly/tiny/research.png'),
    card: require('../assets/shelly/card/research.png'),
    hero: require('../assets/shelly/research.png'),
  },
  coding: {
    tiny: require('../assets/shelly/tiny/coding.png'),
    card: require('../assets/shelly/card/coding.png'),
    hero: require('../assets/shelly/coding.png'),
  },
  learning: {
    tiny: require('../assets/shelly/tiny/learning.png'),
    card: require('../assets/shelly/card/learning.png'),
    hero: require('../assets/shelly/learning.png'),
  },
  planning: {
    tiny: require('../assets/shelly/tiny/planning.png'),
    card: require('../assets/shelly/card/planning.png'),
    hero: require('../assets/shelly/planning.png'),
  },
  celebrate: {
    tiny: require('../assets/shelly/tiny/celebrate.png'),
    card: require('../assets/shelly/card/celebrate.png'),
    hero: require('../assets/shelly/celebrate.png'),
  },
  review: {
    tiny: require('../assets/shelly/tiny/review.png'),
    card: require('../assets/shelly/card/review.png'),
    hero: require('../assets/shelly/review.png'),
  },
  writing: {
    tiny: require('../assets/shelly/tiny/writing.png'),
    card: require('../assets/shelly/card/writing.png'),
    hero: require('../assets/shelly/writing.png'),
  },
  alert: {
    tiny: require('../assets/shelly/tiny/alert.png'),
    card: require('../assets/shelly/card/alert.png'),
    hero: require('../assets/shelly/alert.png'),
  },
  warning: {
    tiny: require('../assets/shelly/tiny/warning.png'),
    card: require('../assets/shelly/card/warning.png'),
    hero: require('../assets/shelly/warning.png'),
  },
  urgent: {
    tiny: require('../assets/shelly/tiny/urgent.png'),
    card: require('../assets/shelly/card/urgent.png'),
    hero: require('../assets/shelly/urgent.png'),
  },
  approved: {
    tiny: require('../assets/shelly/tiny/approved.png'),
    card: require('../assets/shelly/card/approved.png'),
    hero: require('../assets/shelly/approved.png'),
  },
  settings: {
    tiny: require('../assets/shelly/tiny/settings.png'),
    card: require('../assets/shelly/card/settings.png'),
    hero: require('../assets/shelly/settings.png'),
  },
  desk: {
    tiny: require('../assets/shelly/tiny/desk.png'),
    card: require('../assets/shelly/card/desk.png'),
    hero: require('../assets/shelly/desk.png'),
  },
  sleeping: {
    tiny: require('../assets/shelly/tiny/sleeping.png'),
    card: require('../assets/shelly/card/sleeping.png'),
    hero: require('../assets/shelly/sleeping.png'),
  },
  joyful: {
    tiny: require('../assets/shelly/tiny/joyful.png'),
    card: require('../assets/shelly/card/joyful.png'),
    hero: require('../assets/shelly/joyful.png'),
  },
  offline: {
    tiny: require('../assets/shelly/tiny/offline.png'),
    card: require('../assets/shelly/card/offline.png'),
    hero: require('../assets/shelly/offline.png'),
  },
};
