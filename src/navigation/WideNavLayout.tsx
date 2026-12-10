import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CommandPalette } from '../components/CommandPalette';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

/**
 * Wide layouts (medium and expanded) have one navigation: the tab navigator's left rail (AppNavigator sets it). This wrapper adds
 * the keyboard shortcuts and the command palette and gives the screens the full width. On phones it renders nothing extra.
 */
export const WideNavLayout: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  useKeyboardShortcuts(enabled);
  if (!enabled) return <>{children}</>;
  return (
    <View style={styles.fill}>
      {children}
      <CommandPalette />
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
