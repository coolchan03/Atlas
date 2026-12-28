/** Standalone entry for the Windows Quick Ask window. Esc hides the window and keeps the draft. */
import React, { useEffect } from 'react';
import { AppRegistry, View } from 'react-native-web';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QuickAnswerScreen } from '../../src/quick/QuickAnswerScreen';

const host = (): any => (globalThis as any).atlasHost;

const QuickAskApp: React.FC = () => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      void host()?.quickAsk?.close?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, minHeight: '100vh', backgroundColor: '#0F131A' }}>
        <QuickAnswerScreen openInWorkspace={(text) => { void host()?.quickAsk?.openInWorkspace?.(text); }} />
      </View>
    </SafeAreaProvider>
  );
};

AppRegistry.registerComponent('AtlasQuickAsk', () => QuickAskApp);
AppRegistry.runApplication('AtlasQuickAsk', { rootTag: document.getElementById('root')! });
