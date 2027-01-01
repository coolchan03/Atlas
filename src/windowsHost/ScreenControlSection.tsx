import React, { useEffect } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { callDesktop, desktopExtrasAvailable } from './host';
import { useDesktopSettings } from './desktopSettings';

/**
 * Windows app, Coding rules: lets the model look at and use the screen. Off until turned on in the trusted desktop host;
 * the host owns the setting, and each action still asks first with a single-use grant.
 */
export const ScreenControlSection: React.FC = () => {
  const { colors } = useTheme();
  const on = useDesktopSettings((s) => s.screenControl);
  const setOn = useDesktopSettings((s) => s.setScreenControl);
  useEffect(() => {
    if (!desktopExtrasAvailable()) return undefined;
    let active = true;
    callDesktop<{ enabled?: boolean }>('screen:control:status')
      .then((status) => { if (active && typeof status?.enabled === 'boolean') setOn(status.enabled); })
      .catch(() => { if (active) setOn(false); });
    return () => { active = false; };
  }, [setOn]);
  const change = async (next: boolean) => {
    try {
      const status = await callDesktop<{ enabled?: boolean }>('screen:control:set', { enabled: next });
      setOn(status?.enabled === true);
    } catch {
      setOn(false);
    }
  };
  if (!desktopExtrasAvailable()) return null;
  return (
    <View style={styles.wrap} testID="screen-control">
      <Text style={[styles.title, { color: colors.text }]}>Screen control</Text>
      <View style={styles.row}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
Let chats use this PC with your permission. With this switch on, an agent can look at the screen, click, type, press keys, scroll, drag, move or resize windows, use the clipboard and open apps, files or web addresses. It can also use installed Start menu apps, move, copy and make folders inside folders you allow, and use a connected mailbox. A vision model sees the screenshot; any model can use the numbered controls and the text on the screen. The desktop host keeps this switch and asks you before each action. A look is valid for 10 seconds only, and every action needs a fresh look. A point click must match one named control.
        </Text>
        <Switch value={on} onValueChange={change} accessibilityLabel="Screen control" testID="screen-control-switch" />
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
