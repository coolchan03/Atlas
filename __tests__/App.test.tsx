/**
 * App startup tests
 */

import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const appState = {
  setDeviceInfo: jest.fn(),
  setModelRecommendation: jest.fn(),
  setDownloadedModels: jest.fn(),
  setDownloadedImageModels: jest.fn(),
  clearImageModelDownloading: jest.fn(),
  setBackgroundDownload: jest.fn(),
  addDownloadedModel: jest.fn(),
  setDownloadProgress: jest.fn(),
  activeBackgroundDownloads: {
    42: {
      modelId: 'test/model',
      fileName: 'model.gguf',
      quantization: 'Q4_K_M',
      author: 'test',
      totalBytes: 1000,
    },
  },
};

const authState = {
  isEnabled: false,
  isLocked: false,
  setLocked: jest.fn(),
  setLastBackgroundTime: jest.fn(),
};

const unsubscribe = () => undefined;

const mockUseAppStore = Object.assign(
  (selector?: (state: typeof appState) => unknown) => (selector ? selector(appState) : appState),
  {
    getState: () => appState,
    subscribe: jest.fn(() => unsubscribe),
    persist: { hasHydrated: () => true, rehydrate: jest.fn() },
  },
);

const mockUseAuthStore = Object.assign(
  (selector?: (state: typeof authState) => unknown) => (selector ? selector(authState) : authState),
  {
    getState: () => authState,
    subscribe: jest.fn(() => unsubscribe),
  },
);

const mockUseRemoteServerStore = Object.assign(
  () => ({}),
  {
    subscribe: jest.fn(() => unsubscribe),
    persist: { hasHydrated: () => true, rehydrate: jest.fn() },
  },
);

const mockUseWhisperStore = Object.assign(
  () => ({}),
  {
    subscribe: jest.fn(() => unsubscribe),
    getState: () => ({ refreshPresentModels: jest.fn() }),
  },
);

// Controls whether hardware detection fails during a test (used by the boot error retry test).
const mockHardware = { fail: null as Error | null };

const mockModelManager = {
  initialize: jest.fn(() => Promise.resolve()),
  cleanupMMProjEntries: jest.fn(() => Promise.resolve()),
  setBackgroundDownloadMetadataCallback: jest.fn(),
  syncBackgroundDownloads: jest.fn(() => Promise.resolve([])),
  syncCompletedImageDownloads: jest.fn(() => Promise.resolve([])),
  reconcileFinishedImageDownloads: jest.fn(() => Promise.resolve([])),
  // Current API: no args, returns the ids of downloads that were still in flight
  // when the app was killed. App then watches each to completion.
  restoreInProgressDownloads: jest.fn(() => Promise.resolve(['restored-1'])),
  startBackgroundDownloadPolling: jest.fn(),
  getDownloadedModels: jest.fn(() => Promise.resolve([])),
  refreshModelLists: jest.fn(() => Promise.resolve({ textModels: [], imageModels: [] })),
  watchDownload: jest.fn(),
};

jest.mock('../src/navigation', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  return { AppNavigator: () => ReactLocal.createElement(View, { testID: 'app-navigator' }) };
});

jest.mock('../src/services/networkStatus', () => {
  const actual = jest.requireActual('../src/services/networkStatus');
  return { ...actual, startNetworkWatch: jest.fn(() => () => undefined) };
});

jest.mock('../src/screens/LockScreen', () => ({ LockScreen: () => null }));
jest.mock('../src/chats/UndoBar', () => ({ UndoBar: () => null }));
jest.mock('../src/components/RootHosts', () => ({ RootHosts: () => null }));
jest.mock('../src/components/ThemeAtmosphere', () => ({ ThemeAtmosphere: () => null }));

jest.mock('../src/theme', () => ({
  useTheme: () => ({
    colors: {
      background: '#fff',
      primary: '#000',
      text: '#000',
      textSecondary: '#666',
      textMuted: '#999',
      surface: '#eee',
      border: '#ccc',
    },
    isDark: false,
  }),
  // ErrorBoundary's fallback calls useThemedStyles(createStyles); without it the
  // fallback itself throws ("useThemedStyles is not a function"), masking any real
  // startup error behind a secondary crash.
  useThemedStyles: (fn: (colors: any, shadows: any) => any) =>
    fn({
      background: '#fff',
      primary: '#000',
      text: '#000',
      textSecondary: '#666',
      textMuted: '#999',
      surface: '#eee',
      border: '#ccc',
    }, {}),
}));

jest.mock('../src/hooks/useAppState', () => ({ useAppState: jest.fn() }));
jest.mock('../src/hooks/useDownloads', () => ({ useDownloadListeners: jest.fn() }));

jest.mock('../src/utils/logger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock('../src/stores', () => ({
  useAppStore: mockUseAppStore,
  useAuthStore: mockUseAuthStore,
  useRemoteServerStore: mockUseRemoteServerStore,
  useWhisperStore: mockUseWhisperStore,
}));

// Startup side-effect modules are mocked so initializeApp proceeds deterministically
// to the download-restore step instead of blocking on real storage or native I/O.
jest.mock('../src/services/downloadHydration', () => ({ hydrateDownloadStore: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/services/activeDownloadPersistence', () => ({ initActiveDownloadPersistence: jest.fn() }));
jest.mock('../src/services/restoreQueuedDownloads', () => ({ restoreQueuedDownloads: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/services/modelDownloadService/registerProviders', () => ({ registerCoreDownloadProviders: jest.fn() }));
jest.mock('../src/services/loadPolicySync', () => ({ startLoadPolicySync: jest.fn(() => jest.fn()) }));
jest.mock('../src/utils/debugLogFile', () => ({ initDebugLogFile: jest.fn(), appendDebugLine: jest.fn() }));
jest.mock('../src/services/models/modelTierOverrides', () => ({ hydrateModelTierOverrides: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/services/privateImagePurge', () => ({ purgePrivateChatImages: jest.fn(() => Promise.resolve(0)) }));
jest.mock('../src/marketResearch/starter', () => ({ ensureMarketResearchStarter: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/services/exitReasons', () => ({ noteLastExit: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/services/nearbySync/useNearbyPairingIntent', () => ({ useNearbyPairingIntent: jest.fn() }));
jest.mock('../src/share/shareIntake', () => ({ startShareIntake: jest.fn(() => jest.fn()), flushShare: jest.fn() }));
jest.mock('../src/navigation/appLinks', () => ({ startAppLinks: jest.fn(() => jest.fn()), flushAppLink: jest.fn() }));
jest.mock('../src/chats/draftPrune', () => ({ startDraftPrune: jest.fn(() => jest.fn()) }));
jest.mock('../src/schedule/runner', () => ({ startScheduler: jest.fn(() => jest.fn()) }));
jest.mock('../src/widgets/sync', () => ({ startWidgetSync: jest.fn() }));
jest.mock('../src/widgets/nextUp', () => ({ startNextUpWidget: jest.fn() }));
jest.mock('../src/widgets/feedWidget', () => ({ startFeedWidget: jest.fn() }));
jest.mock('../src/widgets/customWidget', () => ({ startCustomWidget: jest.fn() }));
jest.mock('../src/digest/liveAlerts', () => ({ startLiveAlerts: jest.fn(() => jest.fn()) }));
jest.mock('../src/services/github/githubProjects', () => ({ startGitHubProjectSync: jest.fn() }));
jest.mock('../src/services/cacheCleanup', () => ({ sweepOldScratch: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/atlasTools/automaticBackup', () => ({ startAutomaticBackup: jest.fn(() => jest.fn()) }));
jest.mock('../src/atlasMaps/locationNote', () => ({
  refreshLastFix: jest.fn(() => Promise.resolve()),
  refreshNearbyPOI: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/atlasTools/lowPower', () => ({ startLowPowerMonitor: jest.fn(), stopLowPowerMonitor: jest.fn() }));
jest.mock('../src/atlasTools/thermal', () => ({ startThermalMonitor: jest.fn(), stopThermalMonitor: jest.fn() }));
jest.mock('../src/knowledge/controller', () => ({ recoverKnowledge: jest.fn(() => Promise.resolve()) }));
jest.mock('../src/utils/appLog', () => ({
  loadPreviousSession: jest.fn(() => Promise.resolve()),
  flushAppLog: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/utils/releaseJournal', () => ({ installReleaseJournal: jest.fn() }));
jest.mock('../src/utils/developmentLogTap', () => ({ mirrorDevelopmentLog: jest.fn() }));
jest.mock('../src/atlasVoice', () => ({ registerAtlasVoice: jest.fn() }));
jest.mock('../src/bootstrap/atlasHooks', () => ({ registerAtlasHooks: jest.fn() }));
jest.mock('../src/mcp/toolExtension', () => ({ registerMcpToolExtension: jest.fn() }));
jest.mock('../src/music/musicControls', () => ({ connectMusicControls: jest.fn() }));
jest.mock('../src/atlasTools/accel', () => ({ autoPickAcceleration: jest.fn() }));
jest.mock('../src/atlasTools/ctxGuard', () => ({ startCtxRecovery: jest.fn() }));
jest.mock('../src/theme/globalText', () => ({ startTextAppearance: jest.fn() }));
jest.mock('../src/tasks/taskRegistry', () => ({}));

jest.mock('../src/services/hardware', () => ({
  hardwareService: {
    getDeviceInfo: jest.fn(() => {
      if (mockHardware.fail) return Promise.reject(mockHardware.fail);
      return Promise.resolve({ totalMemory: 8 * 1024 * 1024 * 1024 });
    }),
    getModelRecommendation: jest.fn(() => ({ maxParameters: 7, recommendedQuantization: 'Q4_K_M' })),
  },
}));
jest.mock('../src/services/modelManager', () => ({ modelManager: mockModelManager }));
jest.mock('../src/services/authService', () => ({ authService: { hasPassphrase: jest.fn(() => Promise.resolve(false)) } }));
jest.mock('../src/services/rag', () => ({ ragService: { ensureReady: jest.fn(() => Promise.resolve()) } }));
jest.mock('../src/services/remoteServerManager', () => ({ remoteServerManager: { initializeProviders: jest.fn(() => Promise.resolve()) } }));
jest.mock('../src/services/activeModelService', () => ({ activeModelService: { syncWithNativeState: jest.fn() } }));

// NOTE: App is required INSIDE the test, not imported at top level. The jest.mock
// factories above are hoisted above the `const mock*` definitions; a top-level
// `import App` is hoisted too and would run those factories BEFORE the consts
// initialize, so every mocked hook (useAppStore, modelManager, …) captured
// `undefined` → "useAppStore is not a function" during render. Requiring App from
// inside the test defers the factories until the consts exist.

describe('App', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authState.isEnabled = false;
    authState.isLocked = false;
    mockHardware.fail = null;
    require('../src/services/networkStatus').useNetworkStatus.setState({ offline: false });
  });

  it('restores in-flight downloads at startup and watches each to completion', async () => {
    const App = require('../App').default;
    const view = render(<App />);

    // Flush the async startup chain (hydrate → reattach → restore → watch).
    await waitFor(() => expect(mockModelManager.watchDownload).toHaveBeenCalledWith(
      'restored-1',
      expect.any(Function),
      expect.any(Function),
    ));

    // Current startup restore: called with no args (the persisted map + progress
    // callback API was removed when download recovery moved to the downloadStore).
    expect(mockModelManager.restoreInProgressDownloads).toHaveBeenCalledTimes(1);
    // Polling is resumed after the restored ids are re-attached.
    expect(mockModelManager.startBackgroundDownloadPolling).toHaveBeenCalled();
    await waitFor(() => expect(view.getByTestId('app-navigator')).toBeTruthy());
    expect(view.queryByTestId('app-boot-error')).toBeNull();
  });

  it('shows the retry screen when startup fails, then opens the app after Try again', async () => {
    mockHardware.fail = new Error('Storage is full');
    const { hardwareService } = require('../src/services/hardware');
    const App = require('../App').default;
    const view = render(<App />);

    await waitFor(() => expect(view.getByTestId('app-boot-error')).toBeTruthy());
    expect(view.getByRole('header', { name: 'Atlantis could not finish starting' })).toBeTruthy();
    expect(view.getByText(/Your chats and models are saved on your device/)).toBeTruthy();
    expect(view.queryByTestId('app-navigator')).toBeNull();

    mockHardware.fail = null;
    fireEvent.press(view.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(view.getByTestId('app-navigator')).toBeTruthy());
    expect(view.queryByTestId('app-boot-error')).toBeNull();
    expect(view.queryByTestId('app-loading')).toBeNull();
    expect(hardwareService.getDeviceInfo).toHaveBeenCalledTimes(2);
  });

  it('shows the global offline strip above navigation when the device is offline', async () => {
    const { useNetworkStatus } = require('../src/services/networkStatus');
    useNetworkStatus.setState({ offline: true });
    const App = require('../App').default;
    const view = render(<App />);

    await waitFor(() => expect(view.getByTestId('app-navigator')).toBeTruthy());
    expect(view.getByTestId('app-offline-status')).toBeTruthy();
    expect(view.getByTestId('offline-banner')).toBeTruthy();
    await act(async () => { useNetworkStatus.setState({ offline: false }); });
    expect(view.queryByTestId('offline-banner')).toBeNull();
  });

  it('keeps the global offline strip off the lock screen', async () => {
    const { useNetworkStatus } = require('../src/services/networkStatus');
    authState.isEnabled = true;
    authState.isLocked = true;
    useNetworkStatus.setState({ offline: true });
    const App = require('../App').default;
    const view = render(<App />);

    await waitFor(() => expect(view.getByTestId('app-locked')).toBeTruthy());
    expect(view.queryByTestId('app-offline-status')).toBeNull();
    expect(view.queryByTestId('offline-banner')).toBeNull();
    await act(async () => { useNetworkStatus.setState({ offline: false }); });
  });

  it('runs startup once per launch when the app lock setting changes', async () => {
    const { hardwareService } = require('../src/services/hardware');
    const App = require('../App').default;
    const view = render(<App />);

    await waitFor(() => expect(view.getByTestId('app-navigator')).toBeTruthy());
    expect(hardwareService.getDeviceInfo).toHaveBeenCalledTimes(1);

    // Turning the app lock on changes authEnabled, which changes initializeApp's identity.
    authState.isEnabled = true;
    view.rerender(<App />);

    await waitFor(() => expect(view.getByTestId('app-navigator')).toBeTruthy());
    expect(hardwareService.getDeviceInfo).toHaveBeenCalledTimes(1);
    expect(mockModelManager.restoreInProgressDownloads).toHaveBeenCalledTimes(1);
  });
});
