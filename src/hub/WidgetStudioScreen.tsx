/**
 * Widgets in one screen: make a widget from a description, a starter or your saved designs, and design the simple
 * home-screen widget. Both are the existing screens, shown as tabs.
 */
import React from 'react';
import { HubScreen } from './HubScreen';
import { CanvasDesignerScreen } from '../widgets/canvas/CanvasDesignerScreen';
import { WidgetDesignerScreen } from '../widgets/WidgetDesignerScreen';

export const WidgetStudioScreen: React.FC = () => (
  <HubScreen title="Widgets" testID="widget-studio" tabs={[
    { id: 'design', label: 'Make a widget', icon: 'layers', render: () => <CanvasDesignerScreen embedded /> },
    { id: 'designer', label: 'Home-screen widget', icon: 'layout', render: () => <WidgetDesignerScreen embedded /> },
  ]} />
);
