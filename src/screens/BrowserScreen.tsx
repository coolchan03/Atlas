import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, NativeModules, StyleSheet, Text, TextInput, TouchableOpacity, View, findNodeHandle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView, { WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { SIZES } from '../design/tokens';
import { browserService, normalizeBrowseUrl, BrowserBridge } from '../services/browser/browserService';
import { loadPageScript } from '../services/browser/pageScript';
import { tapScript } from '../services/browser/browserTap';
import { VISUAL_UNAVAILABLE, type BrowserScreenshot, type VisualPoint } from '../services/browser/browserVisual';
import { matchVisualPoint } from '../services/browser/visualLocator';
import { useSiteGrants } from '../services/browser/siteGrants';
import { useBrowserHandoff } from '../services/browser/browserHandoff';
import { isAllowedBrowserNavigation } from '../services/tools/urlSafety';
import { ApplySitesSection } from './ApplySitesSection';

const START_PAGE = 'about:blank';
const INITIAL_TAB = { id: 'tab-1', url: START_PAGE, title: '' };
const BLANK_PAGE = /^about:blank\/?$/i;

interface BrowserTabView { id: string; url: string; title: string }

/**
 * The browser Atlas can use for you. The person sees and drives it too: log in to a site here
 * yourself (cookies are kept, so the login stays), and Atlas acts on the page only when asked.
 * Each tab has its own WebView, so page state and history stay separate when tabs switch.
 */
export const BrowserScreen: React.FC = () => {
  const { colors } = useTheme();
  const webRefs = useRef<Record<string, any>>({});
  const lastShotSize = useRef<{ width: number; height: number } | null>(null);
  const [tabs, setTabs] = useState<BrowserTabView[]>([INITIAL_TAB]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [activeId, setActiveId] = useState(INITIAL_TAB.id);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const nextId = useRef(1);
  const loaded = useRef<Set<string>>(new Set([INITIAL_TAB.id]));
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  // Select the stored object, not a fresh array: a new array on every read would re-render forever.
  const sites = Object.keys(useSiteGrants((st) => st.sites));
  const revoke = useSiteGrants((st) => st.revoke);
  const handoff = useBrowserHandoff();

  const showTab = useCallback((id: string) => {
    const tab = tabsRef.current.find((t) => t.id === id);
    if (!tab) return;
    const changed = activeIdRef.current !== id;
    activeIdRef.current = id;
    setActiveId(id);
    setAddress(tab.url === START_PAGE ? '' : tab.url);
    setNote('');
    if (changed) {
      lastShotSize.current = null;
      browserService.tabChanged(tab.url);
    }
  }, []);

  const closeTab = useCallback((id: string) => {
    delete webRefs.current[id];
    loaded.current.delete(id);
    let remaining = tabsRef.current.filter((t) => t.id !== id);
    if (remaining.length === 0) {
      const blank: BrowserTabView = { id: `tab-${(nextId.current += 1)}`, url: START_PAGE, title: '' };
      loaded.current.add(blank.id);
      remaining = [blank];
    }
    tabsRef.current = remaining;
    setTabs(remaining);
    browserService.hostTabClosed(id);
    if (activeIdRef.current === id) showTab(remaining[0].id);
  }, [showTab]);

  const addBlankTab = () => {
    const id = `tab-${(nextId.current += 1)}`;
    const tab: BrowserTabView = { id, url: START_PAGE, title: '' };
    const next = [...tabsRef.current, tab];
    tabsRef.current = next;
    setTabs(next);
    showTab(id);
  };

  useEffect(() => {
    const activeWeb = () => webRefs.current[activeIdRef.current];
    const rememberShot = (shot: BrowserScreenshot) => {
      const width = Number(shot?.width);
      const height = Number(shot?.height);
      if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) lastShotSize.current = { width, height };
    };
    // The visible WebView supplies screenshots and OCR on Windows; Android uses the native module with the WebView's tag.
    // Plain web iframes have neither, so the visual fallback fails closed with VISUAL_UNAVAILABLE.
    const captureScreenshot = async (): Promise<BrowserScreenshot> => {
      const web = activeWeb();
      if (!web) throw new Error(VISUAL_UNAVAILABLE);
      if (typeof web.captureScreenshot === 'function') {
        const shot = await web.captureScreenshot() as BrowserScreenshot;
        rememberShot(shot);
        return shot;
      }
      const native = NativeModules.AtlasBrowserVisual;
      if (native && typeof native.capture === 'function') {
        const tag = findNodeHandle(web);
        if (tag == null) throw new Error(VISUAL_UNAVAILABLE);
        const raw = await native.capture(tag) as { data?: unknown; width?: unknown; height?: unknown };
        const shot: BrowserScreenshot = { data: String(raw?.data ?? ''), width: Number(raw?.width), height: Number(raw?.height), capturedAt: Date.now() };
        rememberShot(shot);
        return shot;
      }
      throw new Error(VISUAL_UNAVAILABLE);
    };
    const locateVisual = async (query: string, screenshot: BrowserScreenshot): Promise<VisualPoint | null> => {
      const web = activeWeb();
      if (web && typeof web.locateVisual === 'function') return await web.locateVisual(query, screenshot) as VisualPoint | null;
      const native = NativeModules.AtlasBrowserVisual;
      if (!native || typeof native.readLines !== 'function') return null;
      const encoded = screenshot.data ?? screenshot.dataUrl;
      if (!encoded) return null;
      const page = await native.readLines(encoded) as { lines?: unknown };
      return matchVisualPoint(query, page?.lines, { width: screenshot.width, height: screenshot.height });
    };
    const bridge: BrowserBridge = {
      load: (url) => activeWeb()?.injectJavaScript(loadPageScript(url)),
      run: (script) => activeWeb()?.injectJavaScript(script),
      createTab: (url) => {
        const id = `tab-${(nextId.current += 1)}`;
        const tab: BrowserTabView = { id, url, title: '' };
        const next = [...tabsRef.current, tab];
        tabsRef.current = next;
        setTabs(next);
        showTab(id);
        return id;
      },
      switchTab: (id) => showTab(id),
      closeTab,
      activeTabId: () => activeIdRef.current,
      captureScreenshot,
      locateVisual,
      tapAt: (x, y) => {
        const web = activeWeb();
        const shot = lastShotSize.current;
        if (!web || !shot) throw new Error(VISUAL_UNAVAILABLE);
        web.injectJavaScript(tapScript(x, y, shot));
      },
    };
    browserService.attach(bridge);
    return () => browserService.detach(bridge);
  }, [closeTab, showTab]);

  const updateTab = (id: string, patch: Partial<BrowserTabView>) => {
    const next = tabsRef.current.map((t) => (t.id === id ? { ...t, ...patch } : t));
    tabsRef.current = next;
    setTabs(next);
    if (id === activeIdRef.current && patch.url && patch.url !== START_PAGE) setAddress(patch.url);
  };

  const goTo = () => {
    try {
      const url = normalizeBrowseUrl(address);
      setNote('');
      webRefs.current[activeIdRef.current]?.injectJavaScript(loadPageScript(url));
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'That is not a web address.');
    }
  };

  const onNavigation = (tab: BrowserTabView, nav: WebViewNavigation) => {
    if (nav.url && nav.url !== START_PAGE) updateTab(tab.id, { url: nav.url, title: nav.title || tab.title });
  };

  const onLoadEnd = (tab: BrowserTabView, url: string) => {
    if (BLANK_PAGE.test(url) && tab.url !== START_PAGE && !loaded.current.has(tab.id)) {
      // A new tab mounts on about:blank; once that page is ready, load the address the tab was opened with.
      loaded.current.add(tab.id);
      webRefs.current[tab.id]?.injectJavaScript(loadPageScript(tab.url));
      return;
    }
    if (tab.id !== activeIdRef.current) return;
    setLoading(false);
    browserService.pageLoaded(url);
  };

  const onMessage = (tab: BrowserTabView, event: WebViewMessageEvent) => {
    const senderUrl = (event.nativeEvent as { url?: string }).url || (tab.url !== START_PAGE ? tab.url : '');
    browserService.receive(event.nativeEvent.data, { tabId: tab.id, ...(senderUrl ? { url: senderUrl } : {}) });
  };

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
      <View style={styles.tabStrip} testID="browser-tabs">
        {tabs.map((tab, index) => {
          const selected = tab.id === activeId;
          const label = tab.title || tab.url.replace(/^https?:\/\//, '') || `Tab ${index + 1}`;
          return (
            <View key={tab.id} style={[styles.tab, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surface : colors.background }]}>
              <TouchableOpacity
                onPress={() => showTab(tab.id)}
                accessibilityRole="button"
                accessibilityLabel={`Show tab: ${label}`}
                accessibilityState={{ selected }}
                style={styles.tabPick}
                testID={`browser-tab-${tab.id}`}
              >
                <Text numberOfLines={1} style={[styles.tabText, { color: selected ? colors.text : colors.textSecondary }]}>{label}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => closeTab(tab.id)}
                accessibilityRole="button"
                accessibilityLabel={`Close tab: ${label}`}
                hitSlop={8}
                style={styles.tabClose}
                testID={`browser-tab-close-${tab.id}`}
              >
                <Icon name="x" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          );
        })}
        <TouchableOpacity
          onPress={addBlankTab}
          accessibilityRole="button"
          accessibilityLabel="New tab"
          style={styles.newTab}
          testID="browser-new-tab"
        >
          <Icon name="plus" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>
      {note ? <Text style={[styles.description, { color: colors.error }]} testID="browser-note" accessibilityRole="alert">{note}</Text> : null}
      {!handoff.active && (
        <TouchableOpacity onPress={() => browserService.takeOver()} accessibilityRole="button" accessibilityLabel="Take over this page" style={styles.resume} testID="browser-take-over">
          <Text style={[styles.action, { color: colors.primary }]}>Take over</Text>
        </TouchableOpacity>
      )}
      {handoff.active && (
        <View style={[styles.handoff, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="browser-handoff">
          <Text style={[styles.description, { color: colors.text }]}>{handoff.message}</Text>
          {(!handoff.blocking || handoff.kind === 'takeover') && (
            <TouchableOpacity onPress={() => browserService.resumeHandoff()} accessibilityRole="button" accessibilityLabel="Resume browser work" style={styles.resume} testID="browser-handoff-resume">
              <Text style={[styles.action, { color: colors.primary }]}>{handoff.kind === 'takeover' ? 'Hand back to Atlantis' : 'I finished this step'}</Text>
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
              <TouchableOpacity onPress={() => revoke(host)} accessibilityRole="button" accessibilityLabel={`Stop allowing ${host}`} hitSlop={10} testID={`revoke-${host}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Remove</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
      <ApplySitesSection address={address} />
      {loading && <ActivityIndicator style={styles.spinner} color={colors.primary} accessibilityLabel="Loading page" />}
      {tabs.map((tab, index) => (
        <View key={tab.id} style={[styles.webWrap, tab.id !== activeId && styles.hidden]}>
          <WebView
            ref={(node) => { if (node) webRefs.current[tab.id] = node; }}
            source={{ uri: START_PAGE }}
            style={styles.web}
            javaScriptEnabled
            domStorageEnabled
            incognito={false}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            setSupportMultipleWindows={false}
            onLoadStart={() => { if (tab.id === activeIdRef.current) setLoading(true); }}
            onLoadEnd={(e) => onLoadEnd(tab, e.nativeEvent.url)}
            onNavigationStateChange={(nav) => onNavigation(tab, nav)}
            onShouldStartLoadWithRequest={(req) => isAllowedBrowserNavigation(req.url)}
            onMessage={(event) => onMessage(tab, event)}
            testID={index === 0 ? 'browser-web' : `browser-web-${tab.id}`}
            accessibilityLabel={`Browser page ${index + 1}`}
          />
        </View>
      ))}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  description: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  bar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.lg, borderWidth: 1, paddingLeft: SPACING.md },
  input: { flex: 1, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  go: { padding: SPACING.md, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  tabStrip: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, gap: SPACING.xs },
  tab: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 6, maxWidth: 180 },
  tabPick: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center', flexShrink: 1 },
  tabText: { ...TYPOGRAPHY.bodySmall, maxWidth: 130 },
  tabClose: { paddingHorizontal: SPACING.xs, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  newTab: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  spinner: { marginVertical: SPACING.xs },
  sites: { marginHorizontal: SPACING.lg, borderWidth: 1, paddingBottom: SPACING.sm },
  handoff: { marginHorizontal: SPACING.lg, marginBottom: SPACING.sm, borderWidth: 1, borderRadius: 8, paddingBottom: SPACING.xs },
  resume: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  siteRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  siteHost: { ...TYPOGRAPHY.bodySmall },
  action: { ...TYPOGRAPHY.bodySmall },
  webWrap: { flex: 1 },
  hidden: { display: 'none' },
  web: { flex: 1 },
});
