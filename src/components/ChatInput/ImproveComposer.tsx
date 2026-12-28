import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { navigationRef } from '../../utils/navigationRef';
import { ImprovePromptSheet } from '../promptImprove/ImprovePromptSheet';
import type { useImprovePrompt } from './useImprovePrompt';
import { createStyles } from './styles';

/** Inline Improve prompt shortcut shown inside the composer pill when its visibility rule allows. */
export const InlineImproveButton: React.FC<{ onPress: () => void }> = ({ onPress }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity
      testID="improve-prompt-inline"
      accessibilityRole="button"
      accessibilityLabel="Improve prompt"
      onPress={onPress}
      style={styles.pillIconButton}
    >
      <Icon name="edit-3" size={18} color={colors.primary} />
    </TouchableOpacity>
  );
};

interface ImproveComposerProps {
  improve: ReturnType<typeof useImprovePrompt>;
  message: string;
  conversationId?: string | null;
  imageMode: boolean;
  imageModelActive: boolean;
  imageModelId?: string | null;
}

/**
 * The Applied -> Undo row above the composer plus the Improve prompt sheet. Kept out of ChatInput so
 * the composer stays within its size limits; both use the same prompt state.
 */
export const ImproveComposer: React.FC<ImproveComposerProps> = ({ improve, message, conversationId, imageMode, imageModelActive, imageModelId }) => {
  const styles = useThemedStyles(createStyles);
  const navigateToModels = () => {
    if (navigationRef.isReady?.()) navigationRef.navigate('ModelsTab', { initialTab: 'text' });
  };
  return (
    <>
      {improve.undo && (
        <View style={styles.undoRow} testID="improve-undo-row">
          <Text style={styles.undoText}>Prompt updated.</Text>
          <TouchableOpacity testID="improve-undo-applied" accessibilityRole="button" accessibilityLabel="Undo prompt change" onPress={improve.undoPrompt} style={styles.undoButton}>
            <Text style={styles.undoButtonText}>Undo</Text>
          </TouchableOpacity>
        </View>
      )}
      <ImprovePromptSheet
        visible={improve.open}
        text={message}
        baseText={improve.baseText}
        conversationId={conversationId}
        imageMode={imageMode}
        imageModelId={imageModelId ?? null}
        imageModelActive={imageModelActive}
        stale={improve.stale}
        initialAction={improve.initialAction}
        initialStyle={improve.initialStyle}
        onClose={improve.closeImprove}
        onApply={improve.applyPrompt}
        onOpenModels={navigateToModels}
      />
    </>
  );
};
