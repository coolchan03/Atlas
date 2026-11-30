/** How much taller the bottom bar must be for its labels when text is larger than normal: the label is one 11 pt line and grows with the text. Pure. */
export function tabBarGrowth(textScale: number): number {
  const scale = Math.min(Math.max(textScale, 1), 2);
  return Math.round(14 * (scale - 1));
}
