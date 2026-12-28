/** Atlantis design system: tokens, the adaptive shell plan, motion, and the brand mark. See docs/design/ATLANTIS_DESIGN_SYSTEM.md. */
export * from './tokens';
export * from './system';
export * from './shell';
export * from './windowsScreenContract';
export * from './shellyStates';
export * from './errorUx';
export * from './a11y';
export * from './responsive';
export * from './informationArchitecture';
export * from './permissions';
export * from './atomicEdit';
export * from './guidedWorkflows';
export { useShell } from './useShell';
export { useShellPrefs } from './shellPrefs';
export { useWindowInfo, parseFolds, startWindowInfo } from './windowInfo';
export { useMotionReduced, useMotionDuration, isMotionReduced } from './motion';
export { AtlantisMark, AtlantisWordmark, BRAND } from './AtlantisMark';
export { HUE, NIGHT, BRAND_HUES, AERO_HUES, ON_COLOR, scrim, glaze, greenWash } from './hues';
