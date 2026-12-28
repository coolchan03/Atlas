import React, { useEffect, useRef, useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING } from '../constants';
import { ImprovePromptSheet } from './promptImprove/ImprovePromptSheet';
import { advanceDraftStamp, sameDraftStamp, type DraftStamp } from '../chats/draftStamp';

export { ACTIONS, IMPROVE_PROMPT, ORGANIZE_PROMPT } from '../prompts/improvePrompt';

const createStyles = () => ({
  trigger: {
    paddingHorizontal: SPACING.sm, minWidth: 44, minHeight: 44,
    alignItems: 'center' as const, justifyContent: 'center' as const,
  },
  undo: {
    paddingHorizontal: SPACING.sm, minWidth: 44, minHeight: 44,
    alignItems: 'center' as const, justifyContent: 'center' as const,
  },
  undoText: { fontWeight: '400' as const },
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
  /** The draft this editor is showing; a pending rewrite is bound to it and its revision. */
  draftId?: string;
}

/** Trigger and sheet for Improve prompt, shared by the full-screen editor. It previews the result and never sends. */
export function RewriteButton({ text, onResult, colors: colorsProp, imageMode = false, imageModelId, onOpenModels, testID = 'rewrite-button', draftId = 'compose' }: RewriteButtonProps) {
  const { colors: themeColors } = useTheme();
  const colors = colorsProp ?? themeColors;
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [baseText, setBaseText] = useState(text);
  const [value, setValue] = useState(text);
  const stampRef = useRef<DraftStamp & { text: string }>({ draftId, revision: 0, text });
  const baseStampRef = useRef<DraftStamp | null>(null);
  const [undo, setUndo] = useState<{ base: string; applied: string } | null>(null);
  useEffect(() => {
    setValue(text);
    // A different parent text retires the old Undo offer; the applied wording keeps it.
    setUndo((current) => (current && current.applied !== text ? null : current));
  }, [text]);
  if (stampRef.current.text !== value || stampRef.current.draftId !== draftId) {
    const next = advanceDraftStamp(stampRef.current, draftId, stampRef.current.text !== value);
    stampRef.current = { ...next, text: value };
  }
  const currentStamp: DraftStamp = { draftId: stampRef.current.draftId, revision: stampRef.current.revision };
  const stale = baseText !== value || !sameDraftStamp(baseStampRef.current, currentStamp);
  const apply = (next: string, meta: { baseText: string }) => {
    if (meta.baseText !== value || !sameDraftStamp(baseStampRef.current, currentStamp)) return false;
    setUndo({ base: value, applied: next });
    onResult(next);
    return true;
  };
  const openSheet = () => {
    setBaseText(value);
    baseStampRef.current = currentStamp;
    setOpen(true);
  };
  const undoRewrite = () => {
    if (!undo) return;
    const { base } = undo;
    setUndo(null);
    onResult(base);
  };
  return (
    <>
      <TouchableOpacity
        onPress={openSheet}
        style={styles.trigger}
        accessibilityRole="button"
        accessibilityLabel="Improve prompt"
        testID={testID}
      >
        <Icon name="edit-3" size={18} color={colors.primary} />
      </TouchableOpacity>
      {undo && (
        <TouchableOpacity
          onPress={undoRewrite}
          style={styles.undo}
          accessibilityRole="button"
          accessibilityLabel="Undo prompt change"
          testID={`${testID}-undo`}
        >
          <Text style={[styles.undoText, { color: colors.primary }]}>Undo</Text>
        </TouchableOpacity>
      )}
      <ImprovePromptSheet
        visible={open}
        text={value}
        baseText={baseText}
        stale={open ? stale : false}
        imageMode={imageMode}
        imageModelId={imageModelId}
        onClose={() => setOpen(false)}
        onApply={apply}
        onOpenModels={onOpenModels}
      />
    </>
  );
}
