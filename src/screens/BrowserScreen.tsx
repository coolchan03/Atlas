import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView, { WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { browserService, normalizeBrowseUrl, BrowserBridge } from '../services/browser/browserService';
import { loadPageScript } from '../services/browser/pageScript';
import { useSiteGrants } from '../services/browser/siteGrants';
import { useBrowserHandoff } from '../services/browser/browserHandoff';
import { isAllowedBrowserNavigation } from '../services/tools/urlSafety';
import { ApplySitesSection } from './ApplySitesSection';

const START_PAGE = 'about:blank';

/**
 * The browser Atlas can use for you. The person sees and drives it too: log in to a site here
 * yourself (cookies are kept, so the login stays), and Atlas acts on the page only when asked.
 */
export const BrowserScreen: React.FC = () => {
  const { colors } = useTheme();
  const webRef = useRef<any>(null);
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  // Select the stored object, not a fresh array: a new array on every read would re-render forever.
  const sites = Object.keys(useSiteGrants((st) => st.sites));
  const revoke = useSiteGrants((st) => st.revoke);
  const handoff = useBrowserHandoff();

  useEffect(() => {
    const bridge: BrowserBridge = {
      load: (url) => webRef.current?.injectJavaScript(loadPageScript(url)),
      run: (script) => webRef.current?.injectJavaScript(script),
    };
    browserService.attach(bridge);
    return () => browserService.detach(bridge);
  }, []);

  const goTo = () => {
    try {
      const url = normalizeBrowseUrl(address);
      setNote('');
      webRef.current?.injectJavaScript(loadPageScript(url));
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'That is not a web address.');
    }
  };

  const onNavigation = (nav: WebViewNavigation) => {
    if (nav.url && nav.url !== START_PAGE) setAddress(nav.url);
  };

  const onMessage = (event: WebViewMessageEvent) => browserService.receive(event.nativeEvent.data);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="browser-screen">
      <ScreenHeader title="Browser" />
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Log in to a site here yourself. Atlas never sees your password. To have Shelly open a page and click for you, turn on Agent mode in Chat settings and ask in chat, for example "Open example.com and click Learn more". When Atlas works on a page it asks you first before it sends, buys, pays or deletes anything, unless you turn on submitting applications for a site below.
      </Text>
      <View style={[styles.bar, { borderColor: colors.border }]}>
        <TextInput
          value={address}
          onChangeText={setAddress}
          placeholder="Web address"
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={goTo}
          style={[styles.input, { color: colors.text }]}
          accessibilityLabel="Web address"
          testID="browser-address"
        />
        <TouchableOpacity onPress={goTo} accessibilityRole="button" accessibilityLabel="Open address" style={styles.go} testID="browser-go">
          <Icon name="arrow-right" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>
      {note ? <Text style={[styles.description, { color: colors.error }]} testID="browser-note">{note}</Text> : null}
      {handoff.active && (
        <View style={[styles.handoff, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="browser-handoff">
          <Text style={[styles.description, { color: colors.text }]}>{handoff.message}</Text>
          {!handoff.blocking && (
            <TouchableOpacity onPress={() => browserService.resumeHandoff()} accessibilityRole="button" accessibilityLabel="Resume browser work" style={styles.resume} testID="browser-handoff-resume">
              <Text style={[styles.action, { color: colors.primary }]}>I finished this step</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {sites.length > 0 && (
        <View style={[styles.sites, { borderColor: colors.border }]} testID="browser-sites">
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Atlantis acts on these sites without asking, for routine presses. Purchases, payments, deletes and sends always ask.
          </Text>
          {sites.map((host) => (
            <View key={host} style={styles.siteRow}>
              <Text style={[styles.siteHost, { color: colors.text }]}>{host}</Text>
              <TouchableOpacity onPress={() => revoke(host)} accessibilityRole="button" accessibilityLabel={`Stop allowing ${host}`} testID={`revoke-${host}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Remove</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
      <ApplySitesSection address={address} />
      {loading && <ActivityIndicator style={styles.spinner} color={colors.primary} />}
      <WebView
        ref={webRef}
        source={{ uri: START_PAGE }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        incognito={false}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        onLoadStart={() => setLoading(true)}
        onLoadEnd={(e) => { setLoading(false); browserService.pageLoaded(e.nativeEvent.url); }}
        onNavigationStateChange={onNavigation}
        onShouldStartLoadWithRequest={(req) => isAllowedBrowserNavigation(req.url)}
        onMessage={onMessage}
        testID="browser-web"
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  description: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  bar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.lg, borderWidth: 1, paddingLeft: SPACING.md },
  input: { flex: 1, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  go: { padding: SPACING.md },
  spinner: { marginVertical: SPACING.xs },
  sites: { marginHorizontal: SPACING.lg, borderWidth: 1, paddingBottom: SPACING.sm },
  handoff: { marginHorizontal: SPACING.lg, marginBottom: SPACING.sm, borderWidth: 1, borderRadius: 8, paddingBottom: SPACING.xs },
  resume: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs },
  siteRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  siteHost: { ...TYPOGRAPHY.bodySmall },
  action: { ...TYPOGRAPHY.bodySmall },
  web: { flex: 1 },
});
