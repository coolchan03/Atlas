import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { desktopExtrasAvailable } from './host';
import { useDesktopSettings } from './desktopSettings';

/** Windows app, Coding rules: lets the model look at and use the screen. Off until turned on; each action still asks first. */
export const ScreenControlSection: React.FC = () => {
  const { colors } = useTheme();
  const on = useDesktopSettings((s) => s.screenControl);
  const setOn = useDesktopSettings((s) => s.setScreenControl);
  if (!desktopExtrasAvailable()) return null;
  return (
    <View style={styles.wrap} testID="screen-control">
      <Text style={[styles.title, { color: colors.text }]}>Screen control</Text>
      <View style={styles.row}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Let chats look at the screen, click, type and press keys. A vision model sees the screenshot; any model can use the numbered controls and the text on the screen. You approve each action. A click needs a look from the last two minutes.
        </Text>
        <Switch value={on} onValueChange={setOn} accessibilityLabel="Screen control" testID="screen-control-switch" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall, flex: 1 },
});
