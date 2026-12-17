/**
 * The Tools tab. It shows the shared Tools library (one screen for every shell, built with the widget host) once that
 * library registers itself here, so the phone has no second catalog; until then it shows the phone Tools page.
 * On a phone the tab draws the top bar itself (see phoneTopBar.tsx).
 */
import React from 'react';
import { create } from 'zustand';
import { View, StyleSheet } from 'react-native';
import { ToolsHubScreen } from './ToolsHubScreen';
import { ShellTopBar } from '../shell/ShellTopBar';
import { usePhone } from './usePhone';

const useToolsLibrary = create<{ screen?: React.ComponentType }>(() => ({}));

/** The Tools library screen calls this once at start; the phone tab then shows it. */
export function registerToolsLibrary(screen: React.ComponentType | undefined): void {
  useToolsLibrary.setState({ screen });
}

export const ToolsTabScreen: React.FC = () => {
  const Library = useToolsLibrary((s) => s.screen);
  const phone = usePhone();
  if (!Library) return <ToolsHubScreen />;
  if (!phone) return <Library />;
  // On a phone the shared library sits under the same top bar as every other page.
  return (
    <View style={styles.fill}>
      <ShellTopBar title="Tools" />
      <View style={styles.fill}><Library /></View>
    </View>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });
