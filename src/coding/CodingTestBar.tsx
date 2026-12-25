import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { useChatStore } from '../stores/chatStore';
import { logIgnored } from '../utils/logIgnored';
import { useCodingRunMeasure } from './codingRunMeasure';
import { testWrittenFiles } from './sandboxTestRun';
import { previewableFile } from './safeFilePreview';
import { openSafePreview } from './openSafePreview';

// One shared empty list: a selector that returns a new [] on every read makes the store report a change each time and React renders forever.
const NO_FILES: never[] = [];

/** Shown above the composer in a coding chat: tests the files the last coding task wrote in the sandbox and posts the result to the chat. */
export const CodingTestBar: React.FC<{ conversationId: string | null | undefined; show: boolean }> = ({ conversationId, show }) => {
  const { colors } = useTheme();
  const files = useCodingRunMeasure((s) => s.last?.files ?? NO_FILES);
  const [busy, setBusy] = useState(false);
  if (!show || !conversationId) return null;
  const press = () => {
    setBusy(true);
    const preview = previewableFile(files);
    testWrittenFiles(files)
      .catch((e: Error) => `The sandbox test could not run: ${e.message}`)
      .then((text) => {
        // A safe file opens in the protected preview even when it needs no sandbox to run.
        if (preview) {
          try { openSafePreview(preview.file.path, preview.language, preview.file.content); } catch (e) { logIgnored('opening the safe file preview')(e); }
        }
        return useChatStore.getState().addMessage(conversationId, { role: 'assistant', content: text });
      })
      .catch(logIgnored('posting the sandbox test result'))
      .finally(() => setBusy(false));
  };
  return (
    <View style={styles.row} testID="coding-test-bar">
      <Button title={busy ? 'Testing...' : 'Test in sandbox'} variant="outline" size="small" disabled={busy} onPress={press} testID="coding-test-sandbox" />
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        {files.length ? `Tests the ${files.length} file${files.length === 1 ? '' : 's'} written last.` : 'Ask for some code, then test it here.'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  hint: { ...TYPOGRAPHY.meta, flex: 1 },
});
