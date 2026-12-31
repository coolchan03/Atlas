import { StyleSheet } from 'react-native';
import { SPACING, TYPOGRAPHY , FONT_SIZE } from '../../constants';

/** Layout shared by the cards that live inside a Home widget row. Colors come from the theme at the call site. */
export const widgetStyles = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: 1, padding: SPACING.md, marginTop: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  detail: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small, marginTop: SPACING.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md + SPACING.xxs, marginTop: SPACING.sm + SPACING.xxs },
  link: { marginTop: SPACING.sm + SPACING.xxs },
  input: { ...TYPOGRAPHY.body, minHeight: 72, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, marginTop: SPACING.sm, marginBottom: SPACING.sm },
  pushRight: { marginLeft: 'auto' },
});
