import React from 'react';
import { CustomAlert, AlertState } from '../../CustomAlert';
import type { FeedbackKind } from '../../../services/replyFeedback';
import { ActionMenuSheet, SelectTextSheet } from './ActionMenuSheet';
import { createStyles } from '../styles';
import type { CheckedCitation } from '../../../study/citations';
import type { GenerationMeta } from '../../../types';

// The action sheets + alert overlays for a message. Split out of ChatMessage so the
// several visibility / capability decisions live here, not in ChatMessage's body.
interface MessageOverlaysProps {
  styles: ReturnType<typeof createStyles>;
  showActionMenu: boolean;
  showSelectText: boolean;
  isUser: boolean;
  canEdit: boolean;
  canRetry: boolean;
  canContinue?: boolean;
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
  onContinue?: () => void;
  onRetryAnotherModel?: () => void;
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
  meta?: Partial<GenerationMeta>;
  sources?: CheckedCitation[];
  generationTimeMs?: number;
  extras?: { pinned: boolean; onPin: () => void; bookmarked?: boolean; onBookmark?: () => void; onCopyPlain?: () => void; onCopyHtml?: () => void; onSlides?: () => void; onCheck?: () => void; onSources?: () => void; onWhy?: () => void; onAsk?: () => void; onBranch?: () => void; onCompareBranch?: () => void; onArtifact?: () => void; onStronger?: () => void };
}

export const MessageOverlays: React.FC<MessageOverlaysProps> = ({
  styles, showActionMenu, showSelectText, isUser,
  canEdit, canRetry, canContinue, canDelete, canSaveToProject, canGenerateImage, canSpeak, showSelectTextAction, displayContent,
  alertState, onCloseActionMenu, onCloseSelectText, onCopy, onEdit,
  onRetry, onContinue, onRetryAnotherModel, canRewind, onRewind, canFeedback, onFeedback, onDelete, onSaveToProject, onGenerateImage, onSpeak, onSelectText, onCloseAlert, meta, sources, generationTimeMs, extras,
}) => (
  <>
    <ActionMenuSheet
      visible={showActionMenu}
      onClose={onCloseActionMenu}
      isUser={isUser}
      canEdit={canEdit}
      canRetry={canRetry}
      canContinue={canContinue}
      canDelete={canDelete}
      canSaveToProject={canSaveToProject}
      canGenerateImage={canGenerateImage}
      canSpeak={canSpeak}
      styles={styles}
      onCopy={onCopy}
      onEdit={onEdit}
      onRetry={onRetry}
      onContinue={onContinue}
      onRetryAnotherModel={onRetryAnotherModel}
      canRewind={canRewind}
      onRewind={onRewind}
      canFeedback={canFeedback}
      onFeedback={onFeedback}
      onDelete={onDelete}
      onSaveToProject={onSaveToProject}
      onGenerateImage={onGenerateImage}
      onSpeak={onSpeak}
      onSelectText={showSelectTextAction ? onSelectText : undefined}
      meta={meta}
      sources={sources}
      displayContent={displayContent}
      generationTimeMs={generationTimeMs}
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
