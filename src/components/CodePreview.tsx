import React from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { previewDocument, type PreviewLanguage } from '../services/sandbox/previewDocument';
import { Button } from './Button';

import { openBeside, useWorkspace } from '../tablet/workspaceStore';
import { useInBesidePane } from '../tablet/besideContext';

/** Opens the preview beside the chat on a tablet or unfolded foldable, or full screen on a phone. */
function openFullScreen(language: PreviewLanguage, code: string, title?: string): void {
  const label = title || `${language.toUpperCase()} preview`;
  openBeside('CodePreview', { language, code, ...(title ? { title } : {}) }, label);
}

/** Shows HTML, CSS, SVG, Markdown, JSON or text as a safe page. Scripts are off, so a preview cannot run code or reach the network. */
export function CodePreview({ language, code, height = 320, title }: { language: PreviewLanguage; code: string; height?: number; title?: string }) {
  const inPanel = useInBesidePane();
  const beside = useWorkspace((s) => s.hosts.length > 0);
  return (
    <View style={[styles.frame, { height }]} testID="code-preview">
      <WebView originWhitelist={['about:*']} source={{ html: previewDocument(language, code) }} javaScriptEnabled={false} testID="code-preview-page" />
      {inPanel ? null : (
        <Button
          title={beside ? 'Open beside chat' : 'Open full screen'}
          variant="outline"
          testID="code-preview-open"
          onPress={() => openFullScreen(language, code, title)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden' },
});
