import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SideRail } from '../components/SideRail';
import { CommandPalette } from '../components/CommandPalette';
import { navigationRef } from '../utils/navigationRef';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

/** Puts the side rail beside the app's screens on wide layouts. On phones the rail renders nothing and the children fill the screen. */
export const WideNavLayout: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  useKeyboardShortcuts(enabled);
  if (!enabled) return <>{children}</>;
  return (
    <View style={styles.row}>
      <SideRail
        onNewChat={() => navigationRef.navigate('Chat')}
        onOpenChat={(conversationId) => navigationRef.navigate('Chat', { conversationId })}
        onOpenProjects={() => navigationRef.navigate('Main', { screen: 'ProjectsTab' })}
        onCodingMode={() => navigationRef.navigate('Chat')}
      />
      <View style={styles.fill}>{children}</View>
      <CommandPalette />
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  fill: { flex: 1 },
});
