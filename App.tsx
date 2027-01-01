/* eslint-disable max-lines -- Root app keeps startup guards, provider tree and lazy screen wiring together. */
/**
 * Off Grid - On-Device AI Chat Application
 * Private AI assistant that runs entirely on your device
 */

// Task Center: its saved list starts loading at launch, and jobs a previous run left queued or running load as interrupted.
import './src/tasks/taskRegistry';
import 'react-native-gesture-handler';
import React, { useEffect, useState, useCallback } from 'react';
import { ActivityIndicator, AppState, Image, Text, View, StyleSheet } from 'react-native';
import { AtlantisMark } from './src/design/AtlantisMark';
import { SystemBars } from 'react-native-edge-to-edge';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { AppNavigator } from './src/navigation';
import { useTheme } from './src/theme';
import { hardwareService } from './src/services/hardware';
import { modelManager } from './src/services/modelManager';
import { authService } from './src/services/authService';
import { ragService } from './src/services/rag';
import { remoteServerManager } from './src/services/remoteServerManager';
import { activeModelService } from './src/services/activeModelService';
import logger from './src/utils/logger';
import { useAppStore, useAuthStore, useRemoteServerStore, useWhisperStore } from './src/stores';
import { useDebugLogsStore } from './src/stores/debugLogsStore';
import { initDebugLogFile, appendDebugLine } from './src/utils/debugLogFile';
import { installReleaseJournal } from './src/utils/releaseJournal';
import { mirrorDevelopmentLog } from './src/utils/developmentLogTap';
import { flushAppLog, loadPreviousSession } from './src/utils/appLog';
import { noteLastExit } from './src/services/exitReasons';
import { hydrateDownloadStore } from './src/services/downloadHydration';
import { initActiveDownloadPersistence } from './src/services/activeDownloadPersistence';
import { restoreQueuedDownloads } from './src/services/restoreQueuedDownloads';
import { startLoadPolicySync } from './src/services/loadPolicySync';
import { registerCoreDownloadProviders } from './src/services/modelDownloadService/registerProviders';
import { useDownloadListeners } from './src/hooks/useDownloads';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { LockScreen } from './src/screens/LockScreen';
import { useAppState } from './src/hooks/useAppState';
import { useDownloadStore } from './src/stores/downloadStore';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { Button } from './src/components/Button';
import { SPACING, TYPOGRAPHY } from './src/constants';
import { registerAtlasVoice } from './src/atlasVoice';
import { startLowPowerMonitor, stopLowPowerMonitor } from './src/atlasTools/lowPower';
import { startThermalMonitor, stopThermalMonitor } from './src/atlasTools/thermal';
import { connectMusicControls } from './src/music/musicControls';
import { autoPickAcceleration } from './src/atlasTools/accel';
import { startCtxRecovery } from './src/atlasTools/ctxGuard';
import { purgePrivateChatImages } from './src/services/privateImagePurge';
import { startTextAppearance } from './src/theme/globalText';
import { useNearbyPairingIntent } from './src/services/nearbySync/useNearbyPairingIntent';
import { startShareIntake, flushShare } from './src/share/shareIntake';
import { UndoBar } from './src/chats/UndoBar';
import { AppOfflineStatusProvider } from './src/components/OfflineQueueNotice';
import { RootHosts } from './src/components/RootHosts';
import { ThemeAtmosphere } from './src/components/ThemeAtmosphere';
import { startScheduler } from './src/schedule/runner';
import { startWidgetSync } from './src/widgets/sync';
import { startNextUpWidget } from './src/widgets/nextUp';
import { startFeedWidget } from './src/widgets/feedWidget';
import { startCustomWidget } from './src/widgets/customWidget';
import { startGitHubProjectSync } from './src/services/github/githubProjects';
import { startLiveAlerts } from './src/digest/liveAlerts';
import { sweepOldScratch } from './src/services/cacheCleanup';
import { logIgnored } from './src/utils/logIgnored';
import { startAutomaticBackup } from './src/atlasTools/automaticBackup';
import { refreshLastFix, refreshNearbyPOI } from './src/atlasMaps/locationNote';
import { navigationRef } from './src/utils/navigationRef';
import { startAppLinks, flushAppLink } from './src/navigation/appLinks';
import { startDraftPrune } from './src/chats/draftPrune';
import { registerAtlasHooks } from './src/bootstrap/atlasHooks';
import { registerMcpToolExtension } from './src/mcp/toolExtension';
import { migrateWritingProjects } from './src/projects/projectSetupWriter';
import { hydrateModelTierOverrides } from './src/services/models/modelTierOverrides';
import { ensureMarketResearchStarter } from './src/marketResearch/starter';

// Atlas: free read-aloud + voice mode + hands-free mode using the phone's own voice.
registerAtlasVoice();
registerAtlasHooks();
registerMcpToolExtension();
connectMusicControls();
autoPickAcceleration();
startCtxRecovery();
startTextAppearance(); // font and text size apply to every Text without a restart

// The app-wide log (every build): the end of the last session is kept for a crash report, and an uncaught error is written to the log before the app handles it.
void loadPreviousSession();
try {
  const errorUtils = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  const previous = errorUtils?.getGlobalHandler();
  errorUtils?.setGlobalHandler((error, fatal) => {
    logger.error(`[UNCAUGHT${fatal ? ' FATAL' : ''}]`, error instanceof Error ? `${error.name}: ${error.message}\n${String(error.stack ?? '').split('\n').slice(0, 8).join('\n')}` : String(error));
    void flushAppLog(); // written now: a fatal error ends the app before the usual few seconds are up
    previous?.(error, fatal);
  });
  // A promise that fails and is never caught (most async failures: model calls, downloads) is logged too.
  require('promise/setimmediate/rejection-tracking').enable({ allRejections: true, onUnhandled: (_id: number, error: unknown) => logger.warn('[UNHANDLED REJECTION]', error instanceof Error ? `${error.name}: ${error.message}` : String(error)) });
} catch { /* the log is a convenience */ }

// Dev-only: mirror logger output into the in-app Debug Logs viewer. The whole block
// is behind __DEV__, so release builds keep main's no-op logger (zero logging cost).
if (__DEV__) {
  const base = { log: logger.log, warn: logger.warn, error: logger.error };
  const tap = (level: 'log' | 'warn' | 'error') => (...args: unknown[]) => {
    mirrorDevelopmentLog(
      level,
      args,
      {
        base: (entryLevel, entryArgs) => base[entryLevel](...entryArgs),
        add: (entry) => useDebugLogsStore.getState().addLog(entry),
        persist: appendDebugLine,
      },
    );
  };
  logger.log = tap('log');
  logger.warn = tap('warn');
  logger.error = tap('error');
  initDebugLogFile();
} else {
  // Release builds: the crash journal keeps the last launch's trace so a crash can be shared afterwards.
  installReleaseJournal(logger);
}

const ensureRemoteServerStoreHydrated = async () => {
  const persistApi = useRemoteServerStore.persist;
  if (!persistApi?.hasHydrated || !persistApi.rehydrate) return;
  if (!persistApi.hasHydrated()) {
    await persistApi.rehydrate();
  }
};

/** The splash while startup runs, and the retry screen when startup fails. */
function StartupScreen({ error = false, onRetry }: { error?: boolean; onRetry?: () => void }) {
  const { colors, isDark } = useTheme();
  return (
    <GestureHandlerRootView style={[styles.flex, { backgroundColor: colors.background }]}>
      <SafeAreaProvider>
        <SystemBars style={isDark ? 'light' : 'dark'} />
        {error ? (
          <View style={styles.bootErrorContainer} testID="app-boot-error">
            <AtlantisMark size={64} color={colors.text} />
            <Text style={[styles.bootErrorTitle, { color: colors.text }]} accessibilityRole="header">Atlantis could not finish starting</Text>
            <Text style={[styles.bootErrorBody, { color: colors.textSecondary }]}>Your chats and models are saved on your device. Check that there is free space, then try again.</Text>
            <Button title="Try again" onPress={onRetry ?? (() => undefined)} testID="app-boot-retry" />
          </View>
        ) : (
          <View style={[styles.loadingContainer, { backgroundColor: colors.background }]} testID="app-loading">
            <AtlantisMark size={72} color={colors.text} />
            <ActivityIndicator size="small" color={colors.primary} style={styles.loadingSpinner} accessibilityLabel="Starting Atlantis" />
          </View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function App() {
  useNearbyPairingIntent();
  useEffect(() => { void noteLastExit(); }, []); // how the last run ended (Android keeps a record), written to the app log of every build
  useEffect(() => startShareIntake(), []);
  useEffect(() => startAppLinks(), []);
  useEffect(() => startDraftPrune(), []); // drafts of private or deleted chats are not kept
  useEffect(() => startScheduler(), []);
  useEffect(() => { startNextUpWidget(); startWidgetSync(); startFeedWidget(); startCustomWidget(); startLiveAlerts(); startGitHubProjectSync(); }, []);
  useEffect(() => { sweepOldScratch().catch(logIgnored('App.tsx startup scratch sweep')); }, []);
  useEffect(() => startAutomaticBackup(), []);
  // Battery and heat watching run while the app is mounted and stop with it (they used to start on import and could never be stopped).
  useEffect(() => {
    startLowPowerMonitor();
    startThermalMonitor();
    return () => { stopLowPowerMonitor(); stopThermalMonitor(); };
  }, []);
  // The delayed update check is cleared if the app goes away before it fires.
  const updateTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (updateTimer.current) clearTimeout(updateTimer.current); }, []);
  // Keep the last GPS reading fresh (only if location was already allowed) so the AI can say roughly where you are.
  useEffect(() => {
    void refreshLastFix();
    void refreshNearbyPOI();
    void require('./src/knowledge/controller').recoverKnowledge().catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { void refreshLastFix(); void refreshNearbyPOI(); require('./src/platform/availabilityEvents').notifyAvailabilityChanged(); } });
    return () => sub.remove();
  }, []);
  useDownloadListeners();
  const [isInitializing, setIsInitializing] = useState(true);
  const [bootError, setBootError] = useState(false);
  const startupStarted = React.useRef(false);
  const setDeviceInfo = useAppStore((s) => s.setDeviceInfo);
  const setModelRecommendation = useAppStore((s) => s.setModelRecommendation);
  const setDownloadedModels = useAppStore((s) => s.setDownloadedModels);
  const setDownloadedImageModels = useAppStore((s) => s.setDownloadedImageModels);

  const { colors, isDark, backdrop } = useTheme();

  const {
    isEnabled: authEnabled,
    isLocked,
    setLocked,
    setLastBackgroundTime,
  } = useAuthStore();

  const reattachTextDownloadRecovery = useCallback(async () => {
    const restoredIds = await modelManager.restoreInProgressDownloads();
    modelManager.startBackgroundDownloadPolling();
    restoredIds.forEach((downloadId) => {
      modelManager.watchDownload(
        downloadId,
        async () => {
          const models = await modelManager.getDownloadedModels();
          setDownloadedModels(models);
          useDownloadStore.getState().remove(
            useDownloadStore.getState().downloadIdIndex[downloadId] ?? '',
          );
        },
        (error: Error) => {
          logger.error('[App] Restored text download failed:', error);
          useDownloadStore.getState().setStatus(downloadId, 'failed', { message: error.message });
        },
      );
    });
  }, [setDownloadedModels]);

  // Handle app state changes for auto-lock
  useAppState({
    onBackground: useCallback(() => {
      if (authEnabled) {
        setLastBackgroundTime(Date.now());
        setLocked(true);
      }
    }, [authEnabled, setLastBackgroundTime, setLocked]),
    onForeground: useCallback(() => {
      // Reconcile JS residency with what native engines actually retained while
      // the app was backgrounded (or released under memory pressure).
      activeModelService.syncWithNativeState().catch((error) => {
        logger.error('[App] Failed to reconcile native model state on foreground:', error);
      });
      // Rebuild the unified store before reattaching JS listeners so restored
      // progress events map onto current download entries instead of racing hydration.
      // NOTE: restoreQueuedDownloads() is intentionally NOT called here — on a foreground
      // resume the process was never killed, so backgroundDownloadService.startQueue (the
      // in-memory FIFO) is still the live source of truth for queued items. Replaying the
      // persisted queue here would DOUBLE-issue starts that are still waiting in memory.
      // Restore is a cold-start-only concern (the queue owner is gone only after a kill).
      hydrateDownloadStore()
        .catch((error) => {
          logger.error('[App] Failed to hydrate download store on foreground:', error);
        })
        .finally(() => {
          reattachTextDownloadRecovery().catch((error) => {
            logger.error('[App] Failed to restore text downloads on foreground:', error);
          });
        });
    }, [reattachTextDownloadRecovery]),
  });

  const ensureAppStoreHydrated = useCallback(async () => {
    const persistApi = useAppStore.persist;
    if (!persistApi?.hasHydrated || !persistApi.rehydrate) return;
    if (!persistApi.hasHydrated()) {
      await persistApi.rehydrate();
    }
  }, []);

  /**
   * Download-state recovery — the chain that reads/repairs the native download DB. Ordered
   * internally exactly as before (hydrate → reattach → register providers → restore queued →
   * image reconcile → model-list refresh), but NOT awaited by the boot gate: under heavy
   * download I/O the Room read alone stalled ~10s (write-lock contention) and blanked boot.
   * Screens read reactive stores, so recovered rows/models appear when this lands.
   */
  const recoverDownloadState = useCallback(() => {
    (async () => {
      // Persist the in-flight download set for the rest of the session (idempotent) BEFORE the first
      // hydrate, so a download started this run is durably recorded and can be stranded as a
      // failed/retriable card — not vanish — if the app is hard-killed mid-transfer (iOS URLSession).
      initActiveDownloadPersistence();
      await hydrateDownloadStore().catch((error) => {
        logger.error('[App] Failed to hydrate download store during startup:', error);
      });
      await reattachTextDownloadRecovery();

      // Register the core download providers so the unified service is reactive for
      // any screen (registration only subscribes — no writes). NOTE: do NOT call
      // modelDownloadService.reconcile() here yet — the existing reattachTextDownload
      // Recovery (above) + the image-resume path are still the owners of post-launch
      // recovery, and running provider reconcile() alongside them = two writers to
      // downloadStore (a download one restores, the other strands). reconcile()
      // becomes the SINGLE owner only once the Download Manager consumes the service
      // and the old recovery paths are folded into the providers.
      registerCoreDownloadProviders();

      // Re-surface QUEUED downloads that never started before an app kill. A queued item (waiting for
      // one of the 3 concurrency slots) has no native row, so hydrateDownloadStore can't recover it —
      // it lives only in the durably-persisted queue. restore replays it through the owning provider's
      // real start (re-creating the pending row + watch); items auto-start as slots free. Runs AFTER
      // provider registration (restore dispatches to the providers) and hydrate (so it dedupes against
      // any native row that DID start). Fire-and-forget: a failure must not abort launch.
      await restoreQueuedDownloads().catch((error) => {
        logger.error('[App] Failed to restore queued downloads during startup:', error);
      });

      // Reconcile image model directories that finished extracting on disk but whose AsyncStorage
      // registration was lost to an app kill. Reads the (just-hydrated) download store, so it lives
      // in this chain; the closing refreshModelLists republishes any recovered models to the UI.
      const activeImageModelIds = new Set(
        Object.values(useDownloadStore.getState().downloads)
          .filter(e => e.modelType === 'image')
          .map(e => e.modelId.replace('image:', '')),
      );
      await modelManager.reconcileFinishedImageDownloads(activeImageModelIds).catch((error) => {
        logger.error('[App] Image model reconciliation failed:', error);
      });
      const { textModels, imageModels } = await modelManager.refreshModelLists();
      setDownloadedModels(textModels);
      setDownloadedImageModels(imageModels);
    })().catch((error) => {
      logger.error('[App] Download-state recovery failed:', error);
    });
  }, [setDownloadedModels, setDownloadedImageModels, reattachTextDownloadRecovery]);

  const initializeApp = useCallback(async () => {
    setBootError(false);
    try {
      // Ensure persisted download metadata is loaded before restore logic reads it.
      await ensureAppStoreHydrated();
      await hydrateModelTierOverrides().catch((error) => logger.warn('[App] Model tier overrides could not load:', error));
      purgePrivateChatImages().catch(() => undefined); void ensureMarketResearchStarter().catch((error) => logger.warn('[App] Market Research starter was not offered:', error));

      // Project the persisted "aggressive model loading" setting onto the residency
      // manager (single owner of the runtime load policy) now that settings are
      // hydrated, and keep it in sync for the app's lifetime.
      startLoadPolicySync();

      // Download-state recovery runs OFF the boot gate (fire-and-forget, order preserved
      // inside recoverDownloadState below): with many WorkManager downloads mid-flight the
      // native Room DB read (getActiveDownloads) sat ~9.5s behind write-lock contention
      // (device 2026-07-13, 9 active downloads) and the WHOLE app was hostage to it. The
      // download rows/badges are reactive projections — they fill in when recovery lands.
      recoverDownloadState();

      // Phase 1: Quick initialization - get app ready to show UI
      // Initialize hardware detection
      const deviceInfo = await hardwareService.getDeviceInfo();
      setDeviceInfo(deviceInfo);

      const recommendation = hardwareService.getModelRecommendation();
      setModelRecommendation(recommendation);

      // Initialize model manager and load downloaded models list
      await modelManager.initialize();

      // Clean up any mmproj files that were incorrectly added as standalone models
      await modelManager.cleanupMMProjEntries();

      // Scan for any models that may have been downloaded externally or
      // while the app was killed. hydrateDownloadStore (called on cold start
      // and foreground resume) repopulates in-flight downloads directly
      // from the native Room DB, replacing the old metadata-callback +
      // syncBackgroundDownloads recovery path.
      const { textModels, imageModels } = await modelManager.refreshModelLists();
      setDownloadedModels(textModels);
      setDownloadedImageModels(imageModels);

      // Ensure remote server store is hydrated before initializing providers,
      // so getServers() / activeServerId reads see persisted data.
      await ensureRemoteServerStoreHydrated();

      // Initialize remote server providers in the background — don't block
      // the home screen while fetching models from potentially unreachable servers.
      remoteServerManager.initializeProviders().catch((err) => {
        logger.error('[App] Failed to initialize remote server providers:', err);
      });

      // Check if passphrase is set and lock app if needed
      const hasPassphrase = await authService.hasPassphrase();
      if (hasPassphrase && authEnabled) {
        setLocked(true);
      }

      // Initialize RAG database tables
      ragService.ensureReady()
        .then(() => migrateWritingProjects())
        .catch((err) => logger.error('Failed to initialize RAG service on startup', err));

      // Show the UI immediately
      setIsInitializing(false);
      // A little later, once a day: is a newer build published? (Settings > App updates turns this off.)
      updateTimer.current = setTimeout(() => {
        // An update check is optional: it must never throw into the app.
        try { void Promise.resolve(require('./src/services/appUpdate').announceUpdateOnce()).catch(() => undefined); } catch { /* ignore */ }
      }, 8000);

      // Reconcile downloaded Whisper models against disk at startup. presentModelIds
      // isn't persisted (the filesystem is the source of truth), so it rehydrates
      // empty — without this scan a freshly launched app shows an already-installed
      // model (e.g. base.en) as "Download" and re-fetches the full file. Fire-and-
      // forget; the Models screen also refreshes on focus.
      useWhisperStore.getState().refreshPresentModels();

      // Models are intentionally NOT warmed at boot — a native model load is heavy
      // and contends with startup, leaving the whole app sluggish in that window.
      // They load lazily instead: the text model on chat entry / before the first
      // generation (useChatScreen + ensureModelLoaded), TTS/STT when those features
      // are first used. This keeps app launch responsive.
    } catch (error) {
      logger.error('[App] Error initializing app:', error);
      // Say what happened and offer a retry, instead of opening an app with half its state loaded.
      setBootError(true);
      setIsInitializing(false);
    }
  }, [
    authEnabled,
    ensureAppStoreHydrated,
    recoverDownloadState,
    setDeviceInfo,
    setDownloadedImageModels,
    setDownloadedModels,
    setLocked,
    setModelRecommendation,
  ]);

  useEffect(() => {
    // Startup runs once per app launch. Turning the app lock on or off changes authEnabled (and so
    // this callback); it must not run hardware detection, download recovery and the update check again.
    if (startupStarted.current) return;
    startupStarted.current = true;
    void initializeApp();
  }, [initializeApp]);

  const retryStartup = useCallback(() => {
    setIsInitializing(true);
    void initializeApp();
  }, [initializeApp]);

  const handleUnlock = useCallback(() => {
    setLocked(false);
  }, [setLocked]);

  if (isInitializing) return <StartupScreen />;

  // Startup failed: explain what to do next and try again. The loading screen above shows while a retry runs.
  if (bootError) return <StartupScreen error onRetry={retryStartup} />;

  // Show lock screen if auth is enabled and app is locked
  if (authEnabled && isLocked) {
    return (
      <GestureHandlerRootView style={[styles.flex, { backgroundColor: colors.background }]} testID="app-locked">
        <SafeAreaProvider>
          <SystemBars style={isDark ? 'light' : 'dark'} />
          <LockScreen onUnlock={handleUnlock} />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={[styles.flex, backdrop ? { backgroundColor: backdrop.solid } : null]}>
      {backdrop ? <BackdropImage uri={backdrop.uri} dim={backdrop.dim} /> : null}
      <SafeAreaProvider>
        <SystemBars style={isDark ? 'light' : 'dark'} />
        <AppOfflineStatusProvider>
        <NavigationContainer
          ref={navigationRef}
          onReady={() => { flushShare(); flushAppLink(); }}
          theme={{
            dark: isDark,
            colors: {
              primary: colors.primary,
              background: colors.background,
              card: colors.surface,
              text: colors.text,
              border: colors.border,
              notification: colors.primary,
            },
            fonts: {
              regular: {
                fontFamily: 'System',
                fontWeight: '400',
              },
              medium: {
                fontFamily: 'System',
                fontWeight: '500',
              },
              bold: {
                fontFamily: 'System',
                fontWeight: '700',
              },
              heavy: {
                fontFamily: 'System',
                fontWeight: '900',
              },
            },
          }}
        >
          <AppNavigator />
        </NavigationContainer>
        </AppOfflineStatusProvider>
        <ThemeAtmosphere />
        <UndoBar />
        <RootHosts />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const BackdropImage: React.FC<{ uri: string; dim: number }> = ({ uri, dim }) => (
  <>
    <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${dim})` }]} />
  </>
);

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingSpinner: { marginTop: 24 },
  bootErrorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  bootErrorTitle: {
    ...TYPOGRAPHY.h2,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
    textAlign: 'center',
  },
  bootErrorBody: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    marginBottom: SPACING.xl,
    maxWidth: 420,
  },
});

// KeyboardProvider drives react-native-keyboard-controller's edge-to-edge-aware
// keyboard avoidance (used by ChatScreen). It must sit above every screen, so
// wrap the whole app once here rather than per return-branch in App().
function AppWithProviders() {
  return (
    <ErrorBoundary>
      <KeyboardProvider>
        <App />
      </KeyboardProvider>
    </ErrorBoundary>
  );
}

export default AppWithProviders;
