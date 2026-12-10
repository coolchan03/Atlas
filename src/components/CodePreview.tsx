import React from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { previewDocument } from '../services/sandbox/previewDocument';
import { Button } from './Button';

/** Opens the full-screen preview. The navigation ref loads only when the button is pressed, so the preview can render anywhere. */
async function openFullScreen(language: 'html' | 'css', code: string): Promise<void> {
  const { navigationRef } = await import('../utils/navigationRef');
  if (navigationRef.isReady()) navigationRef.navigate('CodePreview', { language, code });
}

/** Shows HTML or CSS as a page. Scripts are off, so a preview cannot run code or reach the network by itself. */
export function CodePreview({ language, code, height = 320 }: { language: 'html' | 'css'; code: string; height?: number }) {
  return (
    <View style={[styles.frame, { height }]} testID="code-preview">
      <WebView originWhitelist={['about:*']} source={{ html: previewDocument(language, code) }} javaScriptEnabled={false} testID="code-preview-page" />
      <Button
        title="Open full screen"
        variant="outline"
        testID="code-preview-open"
        onPress={() => { void openFullScreen(language, code); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden' },
});
