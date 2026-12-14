import React from 'react';
import { CustomAlert, AlertState } from '../../CustomAlert';
import type { FeedbackKind } from '../../../services/replyFeedback';
import { ActionMenuSheet, SelectTextSheet } from './ActionMenuSheet';
import { createStyles } from '../styles';

// The action sheets + alert overlays for a message. Split out of ChatMessage so the
// several visibility / capability decisions live here, not in ChatMessage's body.
interface MessageOverlaysProps {
  styles: ReturnType<typeof createStyles>;
  showActionMenu: boolean;
  showSelectText: boolean;
  isUser: boolean;
  canEdit: boolean;
  canRetry: boolean;
  canDelete: boolean;
  canSaveToProject: boolean;
  canGenerateImage: boolean;
  canSpeak: boolean;
  showSelectTextAction: boolean;
  displayContent: string;
  alertState: AlertState;
  onCloseActionMenu: () => void;
  onCloseSelectText: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onRetry: () => void;
  canRewind?: boolean;
  onRewind?: () => void;
  canFeedback?: boolean;
  onFeedback?: (kind: FeedbackKind) => void;
  onDelete: () => void;
  onSaveToProject: () => void;
  onGenerateImage: () => void;
  onSpeak: () => void;
  onSelectText: () => void;
  onCloseAlert: () => void;
  extras?: { pinned: boolean; onPin: () => void; onSlides?: () => void; onCheck?: () => void; onSources?: () => void; onWhy?: () => void; onAsk?: () => void; onBranch?: () => void; onCompareBranch?: () => void; onArtifact?: () => void; onStronger?: () => void };
}

export const MessageOverlays: React.FC<MessageOverlaysProps> = ({
  styles, showActionMenu, showSelectText, isUser,
  canEdit, canRetry, canDelete, canSaveToProject, canGenerateImage, canSpeak, showSelectTextAction, displayContent,
  alertState, onCloseActionMenu, onCloseSelectText, onCopy, onEdit,
  onRetry, canRewind, onRewind, canFeedback, onFeedback, onDelete, onSaveToProject, onGenerateImage, onSpeak, onSelectText, onCloseAlert, extras,
}) => (
  <>
    <ActionMenuSheet
      visible={showActionMenu}
      onClose={onCloseActionMenu}
      isUser={isUser}
      canEdit={canEdit}
      canRetry={canRetry}
      canDelete={canDelete}
      canSaveToProject={canSaveToProject}
      canGenerateImage={canGenerateImage}
      canSpeak={canSpeak}
      styles={styles}
      onCopy={onCopy}
      onEdit={onEdit}
      onRetry={onRetry}
      canRewind={canRewind}
      onRewind={onRewind}
      canFeedback={canFeedback}
      onFeedback={onFeedback}
      onDelete={onDelete}
      onSaveToProject={onSaveToProject}
      onGenerateImage={onGenerateImage}
      onSpeak={onSpeak}
      onSelectText={showSelectTextAction ? onSelectText : undefined}
      extras={extras}
    />
    <SelectTextSheet
      visible={showSelectText}
      onClose={onCloseSelectText}
      content={displayContent}
      styles={styles}
    />
    <CustomAlert visible={alertState.visible} title={alertState.title}
      message={alertState.message} buttons={alertState.buttons} onClose={onCloseAlert} />
  </>
);
