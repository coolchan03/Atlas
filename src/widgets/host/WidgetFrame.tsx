/**
 * Shows one widget instance in a presentation, with the same controls everywhere: expand (inline to a tab or its own
 * screen), collapse (inline), pin (to Home or the project), and close. The widget body is the widget's own component,
 * fed the shared state, so the inline card, the tab and the screen are the same tool, not three copies.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import { useShell } from '../../design/useShell';
import { confirmDiscard } from '../../shell/unsavedChanges';
import { useWidgetInstances } from './instances';
import { presentWidget } from './presenter';
import { useWidget } from './useWidget';
import type { Presentation } from './types';
import { startChatWith } from '../../connect/startChat';

interface Props {
  instanceId: string;
  presentation: Presentation;
  /** Where pinning puts it, such as 'home' or 'project:<id>'. Defaults to Home. */
  pinPlace?: string;
  /** Called after the instance is closed (a tab closes itself, a screen goes back). */
  onClosed?: () => void;
  /** Hide the frame's own title bar (a screen or tab that draws its own header). */
  bare?: boolean;
}

/** Reads the navigator only when a widget is expanded, so screens (and tests) that render a widget need no navigator. */
const openScreen: Parameters<typeof presentWidget>[1] = (...args) => require('../../shell/destinations').go(...args);

/** Starts a chat about a mini app, with what is in it written out so the model can see it. Nothing is sent until the person presses send. */
function askAboutWidget(title: string, state: unknown): void {
  const inside = JSON.stringify(state ?? {}).slice(0, 1500);
  startChatWith({ navigate: openScreen as (name: string, params: object) => void }, { starter: `Help me with my ${title} mini app. What is in it: ${inside}\n\n`, tools: ['calculator', 'manage_document'] });
}

const HeaderButton: React.FC<{ icon: string; label: string; onPress: () => void; color: string; testID?: string; size: number }> = ({ icon, label, onPress, color, testID, size }) => (
  <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.button, { width: size, height: size }]}>
    <Icon name={icon} size={SIZES.icon.sm} color={color} />
  </TouchableOpacity>
);

export const WidgetFrame: React.FC<Props> = ({ instanceId, presentation, pinPlace = 'home', onClosed, bare }) => {
  const { colors } = useTheme();
  const { instance, def, setState, markSaved } = useWidget(instanceId);
  // A touch screen gets full-size buttons; a mouse can use the smaller ones.
  const size = useShell().targetSize;
  if (!instance || !def) {
    return <Text style={[styles.missing, { color: colors.textSecondary }]}>This tool was closed.</Text>;
  }
  const store = useWidgetInstances.getState();
  const inline = presentation === 'inline';
  const collapsed = inline && instance.collapsed;
  const why = def.unavailable?.();
  const Body = def.component;
  const close = () => confirmDiscard({
    filter: (id) => id === `widget:${instanceId}`, action: 'Close',
    // A pinned widget stays where it is pinned, so discarding resets it to a fresh start instead of keeping the unsaved edits.
    proceed: () => { if (instance.pinned) store.setState(instanceId, def.initialState(), false); else store.remove(instanceId); onClosed?.(); },
  });
  return (
    <View testID={`widget-${instance.widgetId}`} style={[styles.frame, inline ? { borderColor: colors.border, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.md } : styles.frameFull]}>
      {!bare && (
        <View style={[styles.head, styles.noShrink]}>
          <Icon name={def.icon} size={SIZES.icon.sm} color={colors.textSecondary} />
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{def.title}{instance.dirty ? ' (unsaved)' : ''}</Text>
          {inline && <HeaderButton size={size} testID="widget-collapse" icon={collapsed ? 'chevron-down' : 'chevron-up'} label={collapsed ? 'Show' : 'Fold away'} color={colors.textSecondary} onPress={() => store.setCollapsed(instanceId, !collapsed)} />}
          {presentation !== 'standalone' && def.presentations.some((p) => p !== 'inline') && (
            <HeaderButton size={size} testID="widget-expand" icon="maximize-2" label="Open larger" color={colors.textSecondary} onPress={() => presentWidget(instance, openScreen)} />
          )}
          <HeaderButton size={size} testID="widget-ask" icon="message-circle" label="Ask the assistant about this" color={colors.textSecondary} onPress={() => askAboutWidget(def.title, instance.state)} />
          <HeaderButton size={size} testID="widget-pin" icon="bookmark" label={instance.pinned ? 'Unpin' : 'Pin'} color={instance.pinned ? colors.primary : colors.textSecondary}
            onPress={() => store.setPinned(instanceId, !instance.pinned, pinPlace)} />
          <HeaderButton size={size} testID="widget-close" icon="x" label="Close" color={colors.textSecondary} onPress={close} />
        </View>
      )}
      {collapsed ? null : why ? (
        <Text style={[styles.missing, { color: colors.textSecondary }]}>{why}</Text>
      ) : (
        <Body instanceId={instanceId} state={instance.state} setState={setState} markSaved={markSaved} presentation={presentation} compact={inline} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { padding: SPACING.sm, gap: SPACING.sm, minWidth: 0 },
  frameFull: { flex: 1, minHeight: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.pointerTarget },
  noShrink: { flexShrink: 0 },
  title: { ...TYPOGRAPHY.label, flex: 1 },
  button: { alignItems: 'center', justifyContent: 'center' },
  missing: { ...TYPOGRAPHY.bodySmall, padding: SPACING.sm },
});
