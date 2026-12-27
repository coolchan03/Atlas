/**
 * Default colours used when a simple home-screen widget design is converted to a canvas design. They live in the
 * design layer because widgets and screens must take colours from the theme, not fixed literals.
 */
export const WIDGET_CONVERT_COLORS = {
  text: '#EEEEEE',
  title: '#FFFFFF',
  divider: '#FFFFFF',
} as const;
