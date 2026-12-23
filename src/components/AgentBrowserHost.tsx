import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { browserService, BrowserBridge } from '../services/browser/browserService';
import { loadPageScript } from '../services/browser/pageScript';
import { useSiteGrants } from '../services/browser/siteGrants';
import { isAllowedBrowserNavigation } from '../services/tools/urlSafety';

/**
 * The page Atlas works on when the person chose not to watch. It is hidden and shares the Browser screen's cookies, so a login done
 * there still holds. Nothing is shown; permission questions still appear, and every send is still logged.
 */
export const AgentBrowserHost: React.FC = () => {
  const hide = useSiteGrants((s) => s.hideAgent);
  return hide ? <HiddenPage /> : null;
};

const HiddenPage: React.FC = () => {
  const webRef = useRef<any>(null);
  useEffect(() => {
    const bridge: BrowserBridge = {
      load: (url) => webRef.current?.injectJavaScript(loadPageScript(url)),
      run: (script) => webRef.current?.injectJavaScript(script),
    };
    browserService.attachFallback(bridge);
    return () => browserService.detachFallback(bridge);
  }, []);
  return (
    <View pointerEvents="none" style={styles.hidden} testID="agent-browser-hidden">
      <WebView
        ref={webRef}
        source={{ uri: 'about:blank' }}
        javaScriptEnabled
        domStorageEnabled
        incognito={false}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        onLoadEnd={(e) => browserService.pageLoaded(e.nativeEvent.url)}
        onShouldStartLoadWithRequest={(req) => isAllowedBrowserNavigation(req.url)}
        onMessage={(e) => browserService.receive(e.nativeEvent.data)}
        style={styles.hidden}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
