/**
 * How a widget or artifact shows on a phone (spec part 11): a short inline preview in the conversation, a bottom sheet
 * for a closer look, and a full-screen view. On a wider window it shows the widget as it is. The widget stays in the same
 * place in the tree either way, so a fold or rotation does not reload it.
 *
 * This frame is for read-only parts of a reply (a long code block, an HTML preview, a chart), which have no state to keep.
 * Tools with state are widgets in the shared host (src/widgets/host): register them there and show them with WidgetFrame;
 * on a phone the host opens them on their own screen, keeping the instance and its unsaved edits on Back.
 */
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { AppSheet } from '../components/AppSheet';
import { SIZES, SPACING, TYPOGRAPHY } from '../design/tokens';
import { usePhone } from './usePhone';
import { askAbout, canAskHere } from './askAbout';

export type WidgetView = 'inline' | 'sheet' | 'full';

interface Props {
  title: string;
  children: React.ReactNode;
  /** What the sheet and the full-screen view show; defaults to the widget itself. */
  renderExpanded?: (view: 'sheet' | 'full') => React.ReactNode;
  /** Height of the inline preview on a phone. */
  inlineHeight?: number;
  /** A widget that already fits needs no expand control. */
  expandable?: boolean;
  /** Just this widget's content, put in the chat's message box by "Ask about this" in the sheet. */
  askText?: string;
  testID?: string;
}

export const PhoneWidgetFrame: React.FC<Props> = ({ title, children, renderExpanded, inlineHeight = 220, expandable = true, askText, testID = 'phone-widget' }) => {
  const phone = usePhone();
  const { colors } = useTheme();
  const [view, setView] = useState<WidgetView>('inline');
  const clamp = phone && expandable;
  const expanded = (v: 'sheet' | 'full') => (renderExpanded ? renderExpanded(v) : children);
  const ask = () => { if (askText && askAbout(askText)) setView('inline'); };
  const askable = !!askText && view !== 'inline' && canAskHere();
  return (
    <View testID={testID}>
      <View style={clamp ? [styles.clamp, { maxHeight: inlineHeight }] : undefined} testID={clamp ? `${testID}-inline` : undefined}>
        {children}
      </View>
      {clamp && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${title}`} testID={`${testID}-expand`}
          onPress={() => setView('sheet')} style={[styles.expand, { borderTopColor: colors.divider }]}>
          <Icon name="maximize-2" size={SIZES.icon.sm} color={colors.primary} />
          <Text style={[styles.expandText, { color: colors.primary }]}>Open</Text>
        </TouchableOpacity>
      )}
      {clamp && (
        <AppSheet visible={view === 'sheet'} onClose={() => setView('inline')} snapPoints={['85%']} title={title}>
          <View style={styles.sheetBar}>
            {askable && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ask about this" testID={`${testID}-ask`} onPress={ask} style={styles.barButton}>
                <Icon name="message-circle" size={SIZES.icon.sm} color={colors.primary} />
                <Text style={[styles.expandText, { color: colors.primary }]}>Ask about this</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Full screen" testID={`${testID}-full`}
              onPress={() => setView('full')} style={styles.barButton}>
              <Icon name="maximize" size={SIZES.icon.sm} color={colors.primary} />
              <Text style={[styles.expandText, { color: colors.primary }]}>Full screen</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.fill} contentContainerStyle={styles.sheetBody} testID={`${testID}-sheet`}>
            {view === 'sheet' && expanded('sheet')}
          </ScrollView>
        </AppSheet>
      )}
      {clamp && (
        <Modal visible={view === 'full'} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setView('inline')}>
          <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID={`${testID}-fullscreen`}>
            <View style={[styles.fullBar, { borderBottomColor: colors.border }]}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" testID={`${testID}-close`}
                onPress={() => setView('inline')} style={styles.barButton}>
                <Icon name="x" size={SIZES.icon.md} color={colors.text} />
              </TouchableOpacity>
              <Text style={[styles.fullTitle, { color: colors.text }]} numberOfLines={1} accessibilityRole="header">{title}</Text>
            </View>
            <ScrollView style={styles.fill} contentContainerStyle={styles.sheetBody}>
              {view === 'full' && expanded('full')}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clamp: { overflow: 'hidden' },
  expand: { minHeight: SIZES.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, borderTopWidth: StyleSheet.hairlineWidth },
  expandText: { ...TYPOGRAPHY.label },
  sheetBar: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.md, paddingHorizontal: SPACING.lg },
  barButton: { minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs },
  sheetBody: { padding: SPACING.lg },
  fullBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  fullTitle: { ...TYPOGRAPHY.h3, flex: 1 },
});
