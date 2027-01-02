import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { useChatStore } from '../stores/chatStore';
import { Alert } from 'react-native';
import { navigationRef } from '../utils/navigationRef';
import { startTeamReview } from './codeReviewHandoff';
import { logIgnored } from '../utils/logIgnored';
import { useCodingRunMeasure } from './codingRunMeasure';
import { testWrittenFiles } from './sandboxTestRun';
import { previewableFile } from './safeFilePreview';
import { openSafePreview } from './openSafePreview';
import { buildSitePreview } from './sitePreview';
import { openSitePreview } from './websitePreview';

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
    const siteFiles = files.map((f) => ({ path: f.path, content: f.content }));
    const site = buildSitePreview(siteFiles);
    testWrittenFiles(files)
      .catch((e: Error) => `The sandbox test could not run: ${e.message}`)
      .then((text) => {
        // A website opens as one rendered page with its CSS and JS inlined. Other safe files open in the protected preview.
        if (site.document && site.entryPath) {
          try { openSitePreview(siteFiles, { preferredEntry: site.entryPath, path: site.entryPath, title: site.entryPath.split('/').pop() }); } catch (e) { logIgnored('opening the website preview')(e); }
        } else if (preview) {
          try { openSafePreview({ path: preview.file.path, language: preview.language, code: preview.file.content }); } catch (e) { logIgnored('opening the safe file preview')(e); }
        }
        return useChatStore.getState().addMessage(conversationId, { role: 'assistant', content: text });
      })
      .catch(logIgnored('posting the sandbox test result'))
      .finally(() => setBusy(false));
  };
  const review = () => {
    const opened = startTeamReview(conversationId, files);
    if ('reason' in opened) Alert.alert('No team review here', opened.reason);
    else if (navigationRef.isReady()) navigationRef.navigate('Chat', { conversationId: opened.chatId });
  };
  return (
    <View style={styles.row} testID="coding-test-bar">
      <Button title={busy ? 'Testing...' : 'Test in sandbox'} variant="outline" size="small" disabled={busy} onPress={press} testID="coding-test-sandbox" />
      {files.length > 0 && <Button title="Review with team" variant="outline" size="small" disabled={busy} onPress={review} testID="coding-review-team" />}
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
