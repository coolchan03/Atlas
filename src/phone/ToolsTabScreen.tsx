/**
 * The Tools tab on a phone: the shared Tools library (one screen for every shell, built with the widget host), so the phone
 * has no second catalog. It is a tab page, so the phone bar stays in view.
 */
import React from 'react';
import { ToolsLibraryScreen } from '../toolsLibrary/ToolsLibraryScreen';

export const ToolsTabScreen: React.FC = () => <ToolsLibraryScreen />;
