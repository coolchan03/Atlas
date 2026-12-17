import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { ISOLATED_PAGE_PROPS } from '../services/sandbox/isolation';
import { typescriptCompiler, TsRequest } from '../services/sandbox/typescriptCompiler';

/** The TypeScript compiler's page. It is never shown: it compiles the model's TypeScript for run_code. */
export const TypeScriptCompilerHost: React.FC = () => {
  const [req, setReq] = useState<TsRequest | null>(null);

  useEffect(() => typescriptCompiler.subscribe(setReq), []);

  if (!req) return null;
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView
        key={req.id}
        originWhitelist={['*']}
        source={{ html: req.html }}
        javaScriptEnabled
        {...ISOLATED_PAGE_PROPS}
        onMessage={(e) => typescriptCompiler.receive(e.nativeEvent.data)}
        style={styles.hidden}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
