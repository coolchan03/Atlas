/**
 * Widget Studio: one place for widgets. The main tab is the full studio with AI-from-description, preview, editing,
 * quick changes and saved layouts (the canvas widget runtime). The simple tab keeps the basic editor, which can be
 * copied into the full studio with one button. Each tab reuses an existing screen.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { HubScreen } from './HubScreen';
import { CanvasDesignerScreen } from '../widgets/canvas/CanvasDesignerScreen';
import { WidgetDesignerScreen } from '../widgets/WidgetDesignerScreen';
import { ActionGateNotice } from '../components/ActionGate';
import { useScreenGuard } from '../platform/actionReadiness';
import { SPACING } from '../constants';
import { useTheme } from '../theme';

export const WidgetStudioScreen: React.FC = () => {
  const { colors } = useTheme();
  const guard = useScreenGuard('WidgetStudio');
  if (guard.checked && !guard.allowed) {
    return (
      <View style={[styles.blocked, { backgroundColor: colors.background }]} testID="widget-studio-blocked">
        <ActionGateNotice message={guard.notice || guard.reason} testID="widget-studio-blocked-notice" />
      </View>
    );
  }
  return (
    <>
      <HubScreen title="Widget Studio" testID="widget-studio" tabs={[
        { id: 'design', label: 'Widget Studio', icon: 'layers', render: () => <CanvasDesignerScreen embedded /> },
        { id: 'designer', label: 'Simple widget', icon: 'layout', render: () => <WidgetDesignerScreen embedded /> },
      ]} />
      {!!guard.notice && (
        <View style={[styles.notice, { backgroundColor: colors.background }]}>
          <ActionGateNotice message={guard.notice} testID="widget-studio-gate" />
        </View>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  blocked: { flex: 1, padding: SPACING.lg },
  notice: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm },
});
