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
const INITIAL_TAB = { id: 'tab-1', url: START_PAGE, title: '' };
const BLANK_PAGE = /^about:blank\/?$/i;

interface BrowserTabView { id: string; url: string; title: string }

/** Builds a coordinate tap script. Screenshot pixels are scaled to the page's CSS viewport before the tap. */
function tapScript(x: number, y: number, shot?: { width: number; height: number } | null): string {
  const scale = shot && shot.width > 0 && shot.height > 0
    ? `var cx = ${x} * ((window.innerWidth || ${shot.width}) / ${shot.width}); var cy = ${y} * ((window.innerHeight || ${shot.height}) / ${shot.height});`
    : `var cx = ${x}; var cy = ${y};`;
  return `(function(){try{${scale} var el=document.elementFromPoint(cx,cy); if(!el){return;} try{el.scrollIntoView({block:'center',inline:'nearest'});}catch(e0){} var r=el.getBoundingClientRect(); var tx=r.left+r.width/2, ty=r.top+r.height/2; ['mousedown','mouseup','click'].forEach(function(t){el.dispatchEvent(new MouseEvent(t,{bubbles:true,clientX:tx,clientY:ty}));}); if(typeof el.click==='function') el.click();}catch(e){}})(); true;`;
}

/**
 * The browser Atlas can use for you. The person sees and drives it too: log in to a site here
 * yourself (cookies are kept, so the login stays), and Atlas acts on the page only when asked.
 * Each tab has its own WebView, so page state and history stay separate when tabs switch.
 */
export const BrowserScreen: React.FC = () => {
  const { colors } = useTheme();
  const webRefs = useRef<Record<string, any>>({});
  const [tabs, setTabs] = useState<BrowserTabView[]>([INITIAL_TAB]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [activeId, setActiveId] = useState(INITIAL_TAB.id);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const nextId = useRef(1);
  const loaded = useRef<Set<string>>(new Set([INITIAL_TAB.id]));
  const shotSize = useRef<{ width: number; height: number } | null>(null);
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  // Select the stored object, not a fresh array: a new array on every read would re-render forever.
  const sites = Object.keys(useSiteGrants((st) => st.sites));
  const revoke = useSiteGrants((st) => st.revoke);
  const handoff = useBrowserHandoff();

  useEffect(() => {
    const activeWeb = () => webRefs.current[activeIdRef.current];
    const showTab = (id: string) => {
      const tab = tabsRef.current.find((t) => t.id === id);
      if (!tab) return;
      activeIdRef.current = id;
      setActiveId(id);
      setAddress(tab.url === START_PAGE ? '' : tab.url);
      setNote('');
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
      closeTab: (id) => {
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
        if (activeIdRef.current === id) showTab(remaining[0].id);
      },
      activeTabId: () => activeIdRef.current,
      tapAt: (x, y) => {
        const web = activeWeb();
        const script = tapScript(x, y, shotSize.current);
        web?.injectJavaScript(script);
      },
    };
    browserService.attach(bridge);
    return () => browserService.detach(bridge);
  }, []);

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
      <View style={styles.tabStrip} testID="browser-tabs">
        {tabs.map((tab, index) => {
          const selected = tab.id === activeId;
          const label = tab.title || tab.url.replace(/^https?:\/\//, '') || `Tab ${index + 1}`;
          return (
            <View key={tab.id} style={[styles.tab, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surface : colors.background }]}>
              <TouchableOpacity
                onPress={() => {
                  activeIdRef.current = tab.id;
                  setActiveId(tab.id);
                  setAddress(tab.url === START_PAGE ? '' : tab.url);
                  setNote('');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Show tab: ${label}`}
                accessibilityState={{ selected }}
                style={styles.tabPick}
                testID={`browser-tab-${tab.id}`}
              >
                <Text numberOfLines={1} style={[styles.tabText, { color: selected ? colors.text : colors.textSecondary }]}>{label}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  delete webRefs.current[tab.id];
                  loaded.current.delete(tab.id);
                  let remaining = tabsRef.current.filter((t) => t.id !== tab.id);
                  if (remaining.length === 0) {
                    const blank: BrowserTabView = { id: `tab-${(nextId.current += 1)}`, url: START_PAGE, title: '' };
                    loaded.current.add(blank.id);
                    remaining = [blank];
                  }
                  tabsRef.current = remaining;
                  setTabs(remaining);
                  if (activeIdRef.current === tab.id) {
                    const pick = remaining[0];
                    activeIdRef.current = pick.id;
                    setActiveId(pick.id);
                    setAddress(pick.url === START_PAGE ? '' : pick.url);
                  }
                }}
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
          onPress={() => {
            const id = `tab-${(nextId.current += 1)}`;
            const tab: BrowserTabView = { id, url: START_PAGE, title: '' };
            const next = [...tabsRef.current, tab];
            tabsRef.current = next;
            setTabs(next);
            activeIdRef.current = id;
            setActiveId(id);
            setAddress('');
            setNote('');
          }}
          accessibilityRole="button"
          accessibilityLabel="New tab"
          style={styles.newTab}
          testID="browser-new-tab"
        >
          <Icon name="plus" size={18} color={colors.primary} />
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
            onLoadStart={() => { if (tab.id === activeIdRef.current) setLoading(true); }}
            onLoadEnd={(e) => onLoadEnd(tab, e.nativeEvent.url)}
            onNavigationStateChange={(nav) => onNavigation(tab, nav)}
            onShouldStartLoadWithRequest={(req) => isAllowedBrowserNavigation(req.url)}
            onMessage={onMessage}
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
  go: { padding: SPACING.md },
  tabStrip: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, gap: SPACING.xs },
  tab: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 6, maxWidth: 180 },
  tabPick: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center', flexShrink: 1 },
  tabText: { ...TYPOGRAPHY.bodySmall, maxWidth: 130 },
  tabClose: { paddingHorizontal: SPACING.xs, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
  newTab: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
  spinner: { marginVertical: SPACING.xs },
  sites: { marginHorizontal: SPACING.lg, borderWidth: 1, paddingBottom: SPACING.sm },
  handoff: { marginHorizontal: SPACING.lg, marginBottom: SPACING.sm, borderWidth: 1, borderRadius: 8, paddingBottom: SPACING.xs },
  resume: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs },
  siteRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  siteHost: { ...TYPOGRAPHY.bodySmall },
  action: { ...TYPOGRAPHY.bodySmall },
  webWrap: { flex: 1 },
  hidden: { display: 'none' },
  web: { flex: 1 },
});
