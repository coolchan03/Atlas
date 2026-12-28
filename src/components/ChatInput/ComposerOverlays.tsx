import React from 'react';
import { Platform } from 'react-native';
import { ImageModeState } from '../../types';
import { SavedPromptsSheet } from '../../prompts/SavedPromptsSheet';
import { QuickSettingsPopover, AttachPickerPopover } from './Popovers';
import { useKeyboardAwarePopover } from './useKeyboardAwarePopover';
import { AlertState, CustomAlert, hideAlert } from '../CustomAlert';

type Popover = ReturnType<typeof useKeyboardAwarePopover>;

interface ComposerOverlaysProps {
  attachPicker: Popover;
  quickSettings: Popover;
  supportsVision: boolean;
  imageMode: ImageModeState;
  imageModelLoaded: boolean;
  supportsThinking: boolean;
  supportsToolCalling: boolean;
  enabledToolCount: number;
  promptsOpen: boolean;
  alertState: AlertState;
  onPhoto: () => void;
  onDocument: () => void;
  onImageModeToggle: () => void;
  onToolsPress?: () => void;
  onOpenPrompts: () => void;
  onClosePrompts: () => void;
  onInsertPrompt: (text: string) => void;
  canImprovePrompt?: boolean;
  onImprovePrompt?: () => void;
  setAlertState: (state: AlertState) => void;
}

/** Popover and alert UI stays separate from the composer layout and send state. */
export const ComposerOverlays: React.FC<ComposerOverlaysProps> = (props) => (
  <>
    {Platform.OS !== 'ios' && <AttachPickerPopover visible={props.attachPicker.visible} onClose={props.attachPicker.hide} anchorY={props.attachPicker.anchor.y} anchorX={props.attachPicker.anchor.x} anchorTop={props.attachPicker.anchor.top} supportsVision={props.supportsVision} onPhoto={props.onPhoto} onDocument={props.onDocument} />}
    <QuickSettingsPopover visible={props.quickSettings.visible} onClose={props.quickSettings.hide} anchorY={props.quickSettings.anchor.y} anchorX={props.quickSettings.anchor.x} anchorTop={props.quickSettings.anchor.top} imageMode={props.imageMode} onImageModeToggle={props.onImageModeToggle} imageModelLoaded={props.imageModelLoaded} supportsThinking={props.supportsThinking} supportsToolCalling={props.supportsToolCalling} enabledToolCount={props.enabledToolCount} onToolsPress={props.onToolsPress} onSavedPrompts={props.onOpenPrompts} canImprovePrompt={props.canImprovePrompt} onImprovePrompt={props.onImprovePrompt} />
    {props.promptsOpen && <SavedPromptsSheet onClose={props.onClosePrompts} onInsert={props.onInsertPrompt} />}
    <CustomAlert visible={props.alertState.visible} title={props.alertState.title} message={props.alertState.message} buttons={props.alertState.buttons} onClose={() => props.setAlertState(hideAlert())} />
  </>
);
