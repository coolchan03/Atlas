import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../../theme';
import { AppSheet } from '../../AppSheet';
import { AnimatedPressable } from '../../AnimatedPressable';
import type { FeedbackKind } from '../../../services/replyFeedback';
import type { CheckedCitation } from '../../../study/citations';
import { useNearbyNavigation } from '../../../connect/navigationContexts';
import type { GenerationMeta } from '../../../types';
import { ReplyDetailsView } from './ReplyDetailsSheet';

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
  /** Reply facts for the Reply details view. */
  meta?: Partial<GenerationMeta>;
  sources?: CheckedCitation[];
  displayContent?: string;
  generationTimeMs?: number;
  /** Pin this message to the Pinned page, and make slides from it. */
  extras?: { pinned: boolean; onPin: () => void; bookmarked?: boolean; onBookmark?: () => void; onCopyPlain?: () => void; onCopyHtml?: () => void; onSlides?: () => void; onCheck?: () => void; onSources?: () => void; onWhy?: () => void; onAsk?: () => void; onBranch?: () => void; onCompareBranch?: () => void; onArtifact?: () => void; onStronger?: () => void };
}

interface MoreRow {
  testID: string;
  icon: string;
  label: string;
  onPress: () => void;
}

function ActionRow({ testID, icon, label, onPress, styles, color, iconColor, trailing }: {
  testID: string; icon: string; label: string; onPress: () => void; styles: any;
  color?: string; iconColor?: string; trailing?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <AnimatedPressable
      testID={testID}
      hapticType="selection"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.actionSheetItem}
      onPress={onPress}
    >
      <Icon name={icon} size={18} color={iconColor ?? colors.textSecondary} />
      <Text style={[styles.actionSheetText, color ? { color } : undefined]}>{label}</Text>
      {trailing ? <View style={styles.actionSheetTrailing}>{trailing}</View> : null}
    </AnimatedPressable>
  );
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
  meta,
  sources,
  displayContent,
  generationTimeMs,
  extras,
}: ActionMenuSheetProps) {
  const { colors } = useTheme();
  const [view, setView] = useState<'menu' | 'details'>('menu');
  const [moreOpen, setMoreOpen] = useState(false);
  const navigation = useNearbyNavigation();

  // Every opening starts at the compact menu, with More actions closed.
  useEffect(() => {
    if (visible) {
      setView('menu');
      setMoreOpen(false);
    }
  }, [visible]);

  const saveShare: MoreRow[] = [];
  if (navigation && displayContent?.trim()) saveShare.push({ testID: 'action-use-elsewhere', icon: 'share-2', label: 'Use this elsewhere', onPress: () => { onClose(); navigation.navigate('Share', { text: displayContent }); } });
  if (canGenerateImage) saveShare.push({ testID: 'action-generate-image', icon: 'image', label: 'Generate Image', onPress: onGenerateImage });
  if (!isUser && extras?.onSlides) saveShare.push({ testID: 'action-slides', icon: 'monitor', label: 'Make slides from this', onPress: extras.onSlides });
  if (!isUser && extras?.onArtifact) saveShare.push({ testID: 'action-artifact', icon: 'file-text', label: 'Save as artifact', onPress: extras.onArtifact });
  if (!isUser && canSaveToProject && onSaveToProject) saveShare.push({ testID: 'action-save-to-project', icon: 'folder-plus', label: 'Save report to project', onPress: onSaveToProject });

  const chatExplore: MoreRow[] = [];
  if (!isUser && extras?.onStronger) chatExplore.push({ testID: 'action-stronger', icon: 'trending-up', label: 'Ask a stronger model', onPress: extras.onStronger });
  if (extras?.onBranch) chatExplore.push({ testID: 'action-branch', icon: 'git-branch', label: 'Branch from here', onPress: extras.onBranch });
  if (extras?.onCompareBranch) chatExplore.push({ testID: 'action-compare-branch', icon: 'columns', label: 'Compare branch replies', onPress: extras.onCompareBranch });
  if (extras) chatExplore.push({ testID: 'action-pin', icon: 'bookmark', label: extras.pinned ? 'Unpin' : 'Pin', onPress: extras.onPin });
  if (extras?.onBookmark) chatExplore.push({ testID: 'action-bookmark', icon: 'tag', label: extras.bookmarked ? 'Remove bookmark' : 'Bookmark message', onPress: extras.onBookmark });

  const hasMore = saveShare.length > 0 || chatExplore.length > 0;
  const showDetails = view === 'details' && !isUser;

  const copyBlock = (
    <View style={styles.actionSheetBlock}>
      <AnimatedPressable testID="action-copy" hapticType="selection" accessibilityRole="button" accessibilityLabel="Copy" style={styles.actionSheetCopyRow} onPress={onCopy}>
        <Icon name="copy" size={18} color={colors.textSecondary} />
        <Text style={styles.actionSheetText}>Copy</Text>
      </AnimatedPressable>
      {(extras?.onCopyPlain || extras?.onCopyHtml) && (
        <View style={styles.actionSheetSubRow}>
          {extras.onCopyPlain && (
            <AnimatedPressable testID="action-copy-plain" hapticType="selection" accessibilityRole="button" accessibilityLabel="Copy as plain text" style={styles.actionSheetSubItem} onPress={extras.onCopyPlain}>
              <Text style={styles.actionSheetSubText}>Plain text</Text>
            </AnimatedPressable>
          )}
          {extras.onCopyHtml && (
            <AnimatedPressable testID="action-copy-html" hapticType="selection" accessibilityRole="button" accessibilityLabel="Copy as HTML" style={styles.actionSheetSubItem} onPress={extras.onCopyHtml}>
              <Text style={styles.actionSheetSubText}>HTML</Text>
            </AnimatedPressable>
          )}
        </View>
      )}
    </View>
  );

  const menu = (
    <>
      {copyBlock}
      {onSelectText && (
        <ActionRow testID="action-select-text" icon="type" label="Select text" onPress={onSelectText} styles={styles} />
      )}
      {!isUser && canSpeak && (
        <ActionRow testID="action-speak" icon="volume-2" label="Speak" onPress={onSpeak} styles={styles} />
      )}
      {canRetry && (
        <ActionRow testID="action-retry" icon="refresh-cw" label={isUser ? 'Resend' : 'Regenerate'} onPress={onRetry} styles={styles} />
      )}
      {!isUser && canContinue && onContinue && (
        <ActionRow testID="action-continue" icon="play" label="Continue answer" onPress={onContinue} styles={styles} />
      )}
      {!isUser && onRetryAnotherModel && (
        <ActionRow testID="action-retry-other-model" icon="cpu" label="Retry with another model" onPress={onRetryAnotherModel} styles={styles} />
      )}
      {isUser && canEdit && (
        <ActionRow testID="action-edit" icon="edit-2" label="Edit" onPress={onEdit} styles={styles} />
      )}
      {isUser && canRewind && onRewind && (
        <ActionRow testID="action-rewind" icon="rotate-ccw" label="Rewind to here" onPress={onRewind} styles={styles} />
      )}
      {!isUser && (
        <ActionRow
          testID="action-reply-details"
          icon="info"
          label="Reply details"
          onPress={() => setView('details')}
          styles={styles}
          trailing={<Icon name="chevron-right" size={16} color={colors.textMuted} />}
        />
      )}
      {hasMore && (
        <AnimatedPressable
          testID="action-more-toggle"
          hapticType="selection"
          accessibilityRole="button"
          accessibilityLabel={moreOpen ? 'Show fewer actions' : 'More actions'}
          accessibilityState={{ expanded: moreOpen }}
          style={styles.actionSheetItem}
          onPress={() => setMoreOpen((open) => !open)}
        >
          <Icon name="more-horizontal" size={18} color={colors.textSecondary} />
          <Text style={styles.actionSheetText}>{moreOpen ? 'Fewer actions' : 'More actions'}</Text>
          <View style={styles.actionSheetTrailing}>
            <Icon name={moreOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
          </View>
        </AnimatedPressable>
      )}
      {moreOpen && hasMore && (
        <View testID="action-more">
          {saveShare.length > 0 && (
            <>
              <Text style={[styles.actionSheetGroupLabel, { color: colors.textMuted }]}>Save & share</Text>
              {saveShare.map((row) => (
                <ActionRow key={row.testID} {...row} styles={styles} />
              ))}
            </>
          )}
          {chatExplore.length > 0 && (
            <>
              <Text style={[styles.actionSheetGroupLabel, { color: colors.textMuted }]}>Chat & explore</Text>
              {chatExplore.map((row) => (
                <ActionRow key={row.testID} {...row} styles={styles} />
              ))}
            </>
          )}
        </View>
      )}
      {canDelete && onDelete && (
        <ActionRow testID="action-delete" icon="trash-2" label="Delete message" onPress={onDelete} styles={styles} color={colors.error} iconColor={colors.error} />
      )}
    </>
  );

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      enableDynamicSizing
      title={showDetails ? 'Reply details' : 'Actions'}
    >
      <ScrollView
        testID="action-menu"
        style={styles.actionSheetScroll}
        contentContainerStyle={styles.actionSheetContent}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {showDetails ? (
          <ReplyDetailsView
            meta={meta}
            sources={sources ?? []}
            content={displayContent ?? ''}
            generationTimeMs={generationTimeMs}
            canFeedback={!!canFeedback && !!onFeedback}
            onFeedback={onFeedback}
            canCheckAnswer={!!extras?.onCheck}
            onCheckAnswer={extras?.onCheck}
            canCheckSources={!!extras?.onSources}
            onCheckSources={extras?.onSources}
            canAsk={!!extras?.onAsk}
            onAsk={extras?.onAsk}
            onBack={() => setView('menu')}
          />
        ) : menu}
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
