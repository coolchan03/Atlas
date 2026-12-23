import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { headlessBrowser, BrowserBridge } from '../services/browser/browserService';
import { loadPageScript } from '../services/browser/pageScript';
import { isAllowedBrowserNavigation } from '../services/tools/urlSafety';

/** The hidden browser for scheduled reads. It is never shown, and it only reads pages: nothing is pressed or typed here. */
export const HeadlessBrowserHost: React.FC = () => {
  const webRef = useRef<any>(null);

  useEffect(() => {
    const bridge: BrowserBridge = {
      load: (url) => webRef.current?.injectJavaScript(loadPageScript(url)),
      run: (script) => webRef.current?.injectJavaScript(script),
    };
    headlessBrowser.attach(bridge);
    return () => headlessBrowser.detach(bridge);
  }, []);

  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView
        ref={webRef}
        source={{ uri: 'about:blank' }}
        javaScriptEnabled
        domStorageEnabled
        incognito={false}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        onLoadEnd={(e) => headlessBrowser.pageLoaded(e.nativeEvent.url)}
        onShouldStartLoadWithRequest={(req) => isAllowedBrowserNavigation(req.url)}
        onMessage={(e) => headlessBrowser.receive(e.nativeEvent.data)}
        style={styles.hidden}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
