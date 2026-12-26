/**
 * Widget Studio: one place for widgets. The main tab is the full studio with AI-from-description, preview, editing,
 * quick changes and saved layouts (the canvas widget runtime). The simple tab keeps the basic home-screen text widget
 * editor, which can be copied into the full studio with one button. Each tab reuses an existing screen.
 */
import React from 'react';
import { HubScreen } from './HubScreen';
import { CanvasDesignerScreen } from '../widgets/canvas/CanvasDesignerScreen';
import { WidgetDesignerScreen } from '../widgets/WidgetDesignerScreen';

export const WidgetStudioScreen: React.FC = () => (
  <HubScreen title="Widget Studio" testID="widget-studio" tabs={[
    { id: 'design', label: 'Widget Studio', icon: 'layers', render: () => <CanvasDesignerScreen embedded /> },
    { id: 'designer', label: 'Simple widget', icon: 'layout', render: () => <WidgetDesignerScreen embedded /> },
  ]} />
);
