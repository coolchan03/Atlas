/**
 * The Tools tab on a phone: the shared Tools library (one screen for every shell, built with the widget host), so the phone
 * has no second catalog. It is a tab page, so the phone bar stays in view.
 */
import React from 'react';
import { ToolsLibraryScreen } from '../toolsLibrary/ToolsLibraryScreen';
import { useShellNav } from '../design/useShellNav';

export const ToolsTabScreen: React.FC = () => {
  const shell = useShellNav();
  // On a phone the tab's own top bar already shows "Tools", so the library hides its own header and top inset.
  return <ToolsLibraryScreen phoneTab={shell.kind === 'phone'} />;
};
