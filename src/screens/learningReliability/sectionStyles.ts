import { StyleSheet } from 'react-native';
import { SPACING, TYPOGRAPHY , FONT_SIZE } from '../../constants';
import { SIZES } from '../../design/tokens';

/** Layout shared by the sections of the learning dashboard. Colors come from the theme where each is used. */
export const sectionStyles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  small: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: SIZES.touchTarget },
  multiline: { minHeight: 64, textAlignVertical: 'top' },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center', alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center' },
});
