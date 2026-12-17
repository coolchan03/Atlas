import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { ISOLATED_PAGE_PROPS } from '../services/sandbox/isolation';
import { codeSandbox, SandboxBridge } from '../services/sandbox/codeSandbox';
import { SANDBOX_HTML } from '../services/sandbox/sandboxPage';

/** The code playground's page. It is never shown: it runs the model's code for run_code. */
export const CodeSandboxHost: React.FC = () => {
  const [epoch, setEpoch] = useState(0);
  const webRef = useRef<any>(null);

  useEffect(() => {
    const bridge: SandboxBridge = {
      run: (script) => webRef.current?.injectJavaScript(script),
      reset: () => setEpoch((e) => e + 1),
    };
    codeSandbox.attach(bridge);
    return () => codeSandbox.detach(bridge);
  }, [epoch]);

  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView
        key={epoch}
        ref={webRef}
        originWhitelist={['*']}
        source={{ html: SANDBOX_HTML }}
        javaScriptEnabled
        {...ISOLATED_PAGE_PROPS}
        onLoadEnd={() => codeSandbox.pageLoaded()}
        onMessage={(e) => codeSandbox.receive(e.nativeEvent.data)}
        style={styles.hidden}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
