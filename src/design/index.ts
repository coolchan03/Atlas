/** Atlantis design system: tokens, the adaptive shell plan, motion, and the brand mark. See docs/design/ATLANTIS_DESIGN_SYSTEM.md. */
export * from './tokens';
export * from './shell';
export { useShell } from './useShell';
export { useShellPrefs } from './shellPrefs';
export { useWindowInfo, parseFolds, startWindowInfo } from './windowInfo';
export { useMotionReduced, useMotionDuration, isMotionReduced } from './motion';
export { AtlantisMark, AtlantisWordmark, BRAND } from './AtlantisMark';
export { HUE, NIGHT, BRAND_HUES, AERO_HUES, ON_COLOR, scrim, glaze, greenWash } from './hues';
