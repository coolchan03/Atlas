/**
 * The Tools tab. It shows the shared Tools library (one screen for every shell, built with the widget host) once that
 * library registers itself here, so the phone has no second catalog; until then it shows the phone Tools page.
 */
import React from 'react';
import { create } from 'zustand';
import { ToolsHubScreen } from './ToolsHubScreen';

const useToolsLibrary = create<{ screen?: React.ComponentType }>(() => ({}));

/** The Tools library screen calls this once at start; the phone tab then shows it. */
export function registerToolsLibrary(screen: React.ComponentType | undefined): void {
  useToolsLibrary.setState({ screen });
}

export const ToolsTabScreen: React.FC = () => {
  const Library = useToolsLibrary((s) => s.screen);
  return Library ? <Library /> : <ToolsHubScreen />;
};
