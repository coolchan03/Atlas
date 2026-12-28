import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { FEEDBACK_LABELS, type FeedbackKind } from '../../../services/replyFeedback';

const KINDS = Object.keys(FEEDBACK_LABELS) as FeedbackKind[];
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../../theme';
import { AppSheet } from '../../AppSheet';
import { AnimatedPressable } from '../../AnimatedPressable';

interface ActionMenuSheetProps {
  visible: boolean;
  onClose: () => void;
  isUser: boolean;
  canEdit: boolean;
  canRetry: boolean;
  canDelete?: boolean;
  canSaveToProject?: boolean;
  canGenerateImage: boolean;
  canSpeak: boolean;
  styles: any;
  onCopy: () => void;
  onEdit: () => void;
  onRetry: () => void;
  canContinue?: boolean;
  onContinue?: () => void;
  onRetryAnotherModel?: () => void;
  canRewind?: boolean;
  onRewind?: () => void;
  canFeedback?: boolean;
  onFeedback?: (kind: FeedbackKind) => void;
  onDelete?: () => void;
  onSaveToProject?: () => void;
  onGenerateImage: () => void;
  onSpeak: () => void;
  /** When provided, shows a "Select text" item (chat mode) for partial copy. */
  onSelectText?: () => void;
  /** Pin this message to the Pinned page, and make slides from it. */
  extras?: { pinned: boolean; onPin: () => void; bookmarked?: boolean; onBookmark?: () => void; onCopyPlain?: () => void; onCopyHtml?: () => void; onSlides?: () => void; onCheck?: () => void; onSources?: () => void; onWhy?: () => void; onAsk?: () => void; onBranch?: () => void; onCompareBranch?: () => void; onArtifact?: () => void; onStronger?: () => void };
}

export function ActionMenuSheet({
  visible,
  onClose,
  isUser,
  canEdit,
  canRetry,
  canDelete,
  canSaveToProject,
  canGenerateImage,
  canSpeak,
  styles,
  onCopy,
  onEdit,
  onRetry,
  canContinue,
  onContinue,
  onRetryAnotherModel,
  canRewind,
  onRewind,
  canFeedback,
  onFeedback,
  onDelete,
  onSaveToProject,
  onGenerateImage,
  onSpeak,
  onSelectText,
  extras,
}: ActionMenuSheetProps) {
  const { colors } = useTheme();

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      enableDynamicSizing
      title="Actions"
    >
      <ScrollView
        testID="action-menu"
        style={styles.actionSheetScroll}
        contentContainerStyle={styles.actionSheetContent}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <AnimatedPressable
          testID="action-copy"
          hapticType="selection"
          style={styles.actionSheetItem}
          onPress={onCopy}
        >
          <Icon name="copy" size={18} color={colors.textSecondary} />
          <Text style={styles.actionSheetText}>Copy</Text>
        </AnimatedPressable>
        {extras?.onCopyPlain && (
          <AnimatedPressable testID="action-copy-plain" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onCopyPlain}>
            <Icon name="file-text" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Copy as plain text</Text>
          </AnimatedPressable>
        )}
        {extras?.onCopyHtml && (
          <AnimatedPressable testID="action-copy-html" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onCopyHtml}>
            <Icon name="code" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Copy as HTML</Text>
          </AnimatedPressable>
        )}

        {onSelectText && (
          <AnimatedPressable
            testID="action-select-text"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onSelectText}
          >
            <Icon name="type" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Select text</Text>
          </AnimatedPressable>
        )}

        {isUser && canRewind && onRewind && (
          <AnimatedPressable
            testID="action-rewind"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onRewind}
          >
            <Icon name="rotate-ccw" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Rewind to here</Text>
          </AnimatedPressable>
        )}

        {!isUser && canFeedback && onFeedback && KINDS.map((kind) => (
          <AnimatedPressable
            key={kind}
            testID={`action-feedback-${kind}`}
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={() => onFeedback(kind)}
          >
            <Icon name="flag" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>{FEEDBACK_LABELS[kind]}</Text>
          </AnimatedPressable>
        ))}

        {isUser && canEdit && (
          <AnimatedPressable
            testID="action-edit"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onEdit}
          >
            <Icon name="edit-2" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Edit</Text>
          </AnimatedPressable>
        )}

        {canRetry && (
          <AnimatedPressable
            testID="action-retry"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onRetry}
          >
            <Icon name="refresh-cw" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>
              {isUser ? 'Resend' : 'Regenerate'}
            </Text>
          </AnimatedPressable>
        )}

        {!isUser && canContinue && onContinue && (
          <AnimatedPressable
            testID="action-continue"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onContinue}
          >
            <Icon name="play" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Continue answer</Text>
          </AnimatedPressable>
        )}

        {!isUser && onRetryAnotherModel && (
          <AnimatedPressable
            testID="action-retry-other-model"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onRetryAnotherModel}
          >
            <Icon name="cpu" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Retry with another model</Text>
          </AnimatedPressable>
        )}

        {canGenerateImage && (
          <AnimatedPressable
            testID="action-generate-image"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onGenerateImage}
          >
            <Icon name="image" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Generate Image</Text>
          </AnimatedPressable>
        )}

        {extras && (
          <AnimatedPressable testID="action-pin" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onPin}>
            <Icon name="bookmark" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>{extras.pinned ? 'Unpin' : 'Pin'}</Text>
          </AnimatedPressable>
        )}
        {extras?.onBookmark && (
          <AnimatedPressable testID="action-bookmark" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onBookmark}>
            <Icon name="tag" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>{extras.bookmarked ? 'Remove bookmark' : 'Bookmark message'}</Text>
          </AnimatedPressable>
        )}
        {extras?.onCheck && !isUser && (
          <AnimatedPressable testID="action-check-answer" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onCheck}>
            <Icon name="check-circle" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Check this answer</Text>
          </AnimatedPressable>
        )}
        {extras?.onSources && !isUser && (
          <AnimatedPressable testID="action-check-sources" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onSources}>
            <Icon name="search" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Check against my sources</Text>
          </AnimatedPressable>
        )}
        {extras?.onAsk && !isUser && (
          <AnimatedPressable testID="action-ask" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onAsk}>
            <Icon name="corner-down-right" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Ask about this</Text>
          </AnimatedPressable>
        )}
        {extras?.onBranch && (
          <AnimatedPressable testID="action-branch" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onBranch}>
            <Icon name="git-branch" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Branch from here</Text>
          </AnimatedPressable>
        )}
        {extras?.onCompareBranch && (
          <AnimatedPressable testID="action-compare-branch" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onCompareBranch}>
            <Icon name="columns" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Compare branch replies</Text>
          </AnimatedPressable>
        )}
        {extras?.onStronger && !isUser && (
          <AnimatedPressable testID="action-stronger" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onStronger}>
            <Icon name="trending-up" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Ask a stronger model</Text>
          </AnimatedPressable>
        )}
        {extras?.onWhy && !isUser && (
          <AnimatedPressable testID="action-why" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onWhy}>
            <Icon name="help-circle" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Why this reply</Text>
          </AnimatedPressable>
        )}
        {extras?.onSlides && !isUser && (
          <AnimatedPressable testID="action-slides" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onSlides}>
            <Icon name="monitor" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Make slides from this</Text>
          </AnimatedPressable>
        )}

        {extras?.onArtifact && !isUser && (
          <AnimatedPressable testID="action-artifact" hapticType="selection" style={styles.actionSheetItem} onPress={extras.onArtifact}>
            <Icon name="file-text" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Save as artifact</Text>
          </AnimatedPressable>
        )}
        {canSaveToProject && onSaveToProject && !isUser && (
          <AnimatedPressable testID="action-save-to-project" hapticType="selection"
            style={styles.actionSheetItem} onPress={onSaveToProject}>
            <Icon name="folder-plus" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Save report to project</Text>
          </AnimatedPressable>
        )}

        {canDelete && onDelete && (
          <AnimatedPressable testID="action-delete" hapticType="selection"
            style={styles.actionSheetItem} onPress={onDelete}>
            <Icon name="trash-2" size={18} color={colors.error} />
            <Text style={[styles.actionSheetText, { color: colors.error }]}>Delete message</Text>
          </AnimatedPressable>
        )}

        {!isUser && canSpeak && (
          <AnimatedPressable
            testID="action-speak"
            hapticType="selection"
            style={styles.actionSheetItem}
            onPress={onSpeak}
          >
            <Icon name="volume-2" size={18} color={colors.textSecondary} />
            <Text style={styles.actionSheetText}>Speak</Text>
          </AnimatedPressable>
        )}
      </ScrollView>
    </AppSheet>
  );
}

interface SelectTextSheetProps {
  visible: boolean;
  onClose: () => void;
  content: string;
  styles: any;
}

/**
 * Read-only sheet that presents the message text fully selectable, so the user
 * can select part of it and copy via the native selection toolbar. This avoids
 * the conflict where the bubble's long-press opens the action menu before the
 * OS text-selection gesture can start.
 */
export function SelectTextSheet({ visible, onClose, content, styles }: SelectTextSheetProps) {
  return (
    <AppSheet visible={visible} onClose={onClose} title="SELECT TEXT" enableDynamicSizing>
      <View style={styles.selectTextContent}>
        <Text style={styles.selectTextHint}>Long-press to select, then copy.</Text>
        <ScrollView style={styles.selectTextScroll} nestedScrollEnabled>
          <Text selectable testID="select-text-body" style={styles.selectTextBody}>
            {content}
          </Text>
        </ScrollView>
      </View>
    </AppSheet>
  );
}

