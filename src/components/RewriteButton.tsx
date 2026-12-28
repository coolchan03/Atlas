import React, { useEffect, useState } from 'react';
import { TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING } from '../constants';
import { ImprovePromptSheet } from './promptImprove/ImprovePromptSheet';

export { ACTIONS, IMPROVE_PROMPT, ORGANIZE_PROMPT } from '../prompts/improvePrompt';

const createStyles = () => ({
  trigger: {
    paddingHorizontal: SPACING.sm, minWidth: 44, minHeight: 44,
    alignItems: 'center' as const, justifyContent: 'center' as const,
  },
});

interface RewriteButtonProps {
  text: string;
  onResult: (text: string) => void;
  colors?: any;
  /** Show the image style choices when the composer is in image mode. */
  imageMode?: boolean;
  imageModelId?: string | null;
  onOpenModels?: () => void;
  testID?: string;
}

/** Trigger and sheet for Improve prompt, shared by the full-screen editor. It previews the result and never sends. */
export function RewriteButton({ text, onResult, colors: colorsProp, imageMode = false, imageModelId, onOpenModels, testID = 'rewrite-button' }: RewriteButtonProps) {
  const { colors: themeColors } = useTheme();
  const colors = colorsProp ?? themeColors;
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [baseText, setBaseText] = useState(text);
  const [value, setValue] = useState(text);
  useEffect(() => { setValue(text); }, [text]);
  const apply = (next: string, meta: { baseText: string }) => {
    if (meta.baseText !== value) return false;
    onResult(next);
    return true;
  };
  return (
    <>
      <TouchableOpacity
        onPress={() => { setBaseText(value); setOpen(true); }}
        style={styles.trigger}
        accessibilityRole="button"
        accessibilityLabel="Improve prompt"
        testID={testID}
      >
        <Icon name="edit-3" size={18} color={colors.primary} />
      </TouchableOpacity>
      <ImprovePromptSheet
        visible={open}
        text={value}
        baseText={baseText}
        imageMode={imageMode}
        imageModelId={imageModelId}
        onClose={() => setOpen(false)}
        onApply={apply}
        onOpenModels={onOpenModels}
      />
    </>
  );
}
