import React from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { previewDocument, type PreviewLanguage } from '../services/sandbox/previewDocument';
import { Button } from './Button';

import { openBeside, useWorkspace } from '../tablet/workspaceStore';
import { useInBesidePane } from '../tablet/besideContext';

/** Opens the preview beside the chat on a tablet or unfolded foldable, or full screen on a phone. */
function openFullScreen(options: { language: PreviewLanguage; code: string; title?: string; allowScripts?: boolean }): void {
  const { language, code, title, allowScripts = false } = options;
  const label = title || `${language.toUpperCase()} preview`;
  openBeside('CodePreview', { language, code, allowScripts, ...(title ? { title } : {}) }, label);
}

export interface CodePreviewProps {
  language: PreviewLanguage;
  code: string;
  height?: number;
  title?: string;
  /** Generated site preview: scripts may run and network resources may load. */
  allowScripts?: boolean;
}

/** Shows HTML, CSS, SVG, Markdown, JSON or text as a preview page. Network resources may load. Scripts are off unless the preview is for a generated site. */
export function CodePreview({ language, code, height = 320, title, allowScripts = false }: CodePreviewProps) {
  const inPanel = useInBesidePane();
  const beside = useWorkspace((s) => s.hosts.length > 0);
  return (
    <View style={[styles.frame, { height }]} testID="code-preview">
      <WebView
        originWhitelist={['*']}
        source={{ html: previewDocument(language, code, { allowScripts }) }}
        javaScriptEnabled={allowScripts}
        onShouldStartLoadWithRequest={(request: { url: string }) => !request.url || /^(?:about:|data:|blob:|https?:)/i.test(request.url)}
        testID="code-preview-page"
        accessibilityHint={allowScripts ? 'scripts on, network on' : 'scripts off, network on'}
      />
      {inPanel ? null : (
        <Button
          title={beside ? 'Open beside chat' : 'Open full screen'}
          variant="outline"
          testID="code-preview-open"
          onPress={() => openFullScreen({ language, code, ...(title ? { title } : {}), allowScripts })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden' },
});
