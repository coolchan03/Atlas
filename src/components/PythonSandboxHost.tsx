import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { ISOLATED_PAGE_PROPS } from '../services/sandbox/isolation';
import { pythonSandbox, PythonRequest } from '../services/sandbox/pythonSandbox';

/** The Python engine's page. It is never shown: it runs the model's Python for run_code. */
export const PythonSandboxHost: React.FC = () => {
  const [req, setReq] = useState<PythonRequest | null>(null);

  useEffect(() => pythonSandbox.subscribe(setReq), []);

  if (!req) return null;
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView
        key={req.id}
        originWhitelist={['*']}
        source={{ html: req.html }}
        javaScriptEnabled
        {...ISOLATED_PAGE_PROPS}
        onMessage={(e) => pythonSandbox.receive(e.nativeEvent.data)}
        style={styles.hidden}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
