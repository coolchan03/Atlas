/* eslint-disable max-lines -- The onboarding model screen keeps startup, network, curated and download sections together. */
import { logIgnored } from '../utils/logIgnored';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  Platform,
  } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, Card, ModelCard } from '../components';
import { ModelFitNotice } from '../components/ModelFitNotice';
import { ErrorState } from '../components/ErrorState';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { RemoteServerModal } from '../components/RemoteServerModal';
import { useTheme, useThemedStyles } from '../theme';
import { useWideLayout } from '../hooks/useWideLayout';
import { getUserFacingDownloadMessage } from '../utils/downloadErrors';
import { isAccelerableQuant } from '../utils/acceleration';
import type { ThemeColors, ThemeShadows } from '../theme';
import { RECOMMENDED_MODELS, TYPOGRAPHY, SPACING, } from '../constants';
import { useAppStore } from '../stores';
import { useDownloadStore, isActiveStatus } from '../stores/downloadStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { hardwareService, modelManager, remoteServerManager } from '../services';
import { startModelDownload } from '../services/startModelDownload';
import { recommendedModelsForDevice, trendingModelIdsForDevice } from '../utils/recommendedModels';
import { fileExceedsBudget } from '../services/memoryBudget';
import { discoverLANServers } from '../services/networkDiscovery';
import { ModelFile, DownloadedModel, RemoteServer } from '../types';
import { RootStackParamList } from '../navigation/types';
import { fetchModelFiles, NetworkSection, LimitedCompatibilityNotice } from './ModelDownloadHelpers';
import {
  LITERT_PARENT_ID,
  buildCuratedLiteRTFiles,
  getCuratedLiteRTEntry,
  curatedLiteRTDownloadWarning,
  CuratedLiteRTEntry,
} from '../services/curatedLiteRTRegistry';
import { makeModelKey } from '../utils/modelKey';
import logger from '../utils/logger';
import { quickImportModel } from './ModelsScreen/quickImport';

type Props = { navigation: NativeStackNavigationProp<RootStackParamList, 'ModelDownload'> };

interface RecommendedCardProps {
  model: typeof RECOMMENDED_MODELS[number];
  recFile: ModelFile;
  index: number;
  progress: { progress: number; queued?: boolean; bytes?: { downloaded: number; total: number } } | null | undefined;
  downloaded: DownloadedModel | undefined;
  totalRamGB: number;
  isTrending: boolean;
  onDownload: () => void;
  onCancel: () => void;
}

const RecommendedModelCard: React.FC<RecommendedCardProps> = ({ model, recFile, index, progress, downloaded, totalRamGB, isTrending, onDownload, onCancel }) => (
  <ModelCard
    key={model.id}
    testID={`recommended-model-${index}`}
    compact
    model={{ id: model.id, name: model.name, author: model.id.split('/')[0], description: model.description, modelType: model.type, paramCount: model.params, minRamGB: model.minRam }}
    file={recFile}
    downloadedModel={downloaded}
    isDownloaded={!!downloaded}
    isDownloading={!!progress && !progress.queued}
    isQueued={!!progress?.queued}
    downloadProgress={progress?.progress}
    downloadBytes={progress?.bytes}
    isCompatible={model.minRam <= totalRamGB && (!model.maxRam || totalRamGB <= model.maxRam)}
    isTrending={isTrending}
    supportsAcceleration={isAccelerableQuant(recFile.quantization)}
    onDownload={downloaded ? undefined : onDownload}
    onCancel={progress ? onCancel : undefined}
  />
);

interface LiteRTCardProps {
  file: ModelFile;
  index: number;
  curatedEntry: CuratedLiteRTEntry | undefined;
  progress: { progress: number; queued?: boolean; bytes?: { downloaded: number; total: number } } | null | undefined;
  downloaded: DownloadedModel | undefined;
  totalRamGB: number;
  onDownload: () => void;
  onCancel: () => void;
}

// Curated LiteRT models surface at the top of the on-device list (Android only;
// the LiteRT engine is Android-only). They download straight through the same
// handlers as the GGUF cards — `file.downloadUrl` and the `.litertlm` extension
// route the request to the LiteRT engine with no extra wiring.
const LiteRTModelCard: React.FC<LiteRTCardProps> = ({ file, index, curatedEntry, progress, downloaded, totalRamGB, onDownload, onCancel }) => (
  <ModelCard
    testID={`litert-model-${index}`}
    compact
    model={{ id: LITERT_PARENT_ID, name: curatedEntry?.displayName ?? file.name, author: 'google', description: curatedEntry?.highlight, modelType: 'vision' }}
    file={file}
    downloadedModel={downloaded}
    isDownloaded={!!downloaded}
    isDownloading={!!progress && !progress.queued}
    isQueued={!!progress?.queued}
    downloadProgress={progress?.progress}
    downloadBytes={progress?.bytes}
    // Offer the card (enable its download button) when the file fits the budget OR carries a
    // device-aware warning — the "Download anyway" sheet in handleLiteRTDownload is the guard for
    // the over-budget case. Both branches route through the single owners (fileExceedsBudget +
    // curatedLiteRTDownloadWarning), never a re-inlined budget calc. A card disabled here would make
    // its warning branch unreachable (button disabled), which was the #510 defect.
    isCompatible={!fileExceedsBudget(file.size, totalRamGB) || curatedLiteRTDownloadWarning(file.name, file.size, totalRamGB) !== null}
    recommended={{ pillLabel: 'Recommended' }}
    supportsAcceleration
    onDownload={downloaded ? undefined : onDownload}
    onCancel={progress ? onCancel : undefined}
  />
);

/** Active-download progress for a card, or null when the model isn't downloading.
 *  `queued` (store status 'pending') drives the "Queued" label vs a live progress bar.
 *  `bytes` feeds the shared card's "X MB / Y MB" line so onboarding matches the
 *  Text/Image/STT tabs (same ModelCard, same props) instead of showing % only. */
export function downloadProgressFor(
  entry: { status: string; progress: number; bytesDownloaded?: number; totalBytes?: number; combinedTotalBytes?: number; mmProjBytesDownloaded?: number } | undefined,
): { progress: number; queued: boolean; bytes?: { downloaded: number; total: number } } | null {
  if (!entry || !isActiveStatus(entry.status as any)) return null;
  const total = entry.combinedTotalBytes ?? entry.totalBytes ?? 0;
  const downloaded = (entry.bytesDownloaded ?? 0) + (entry.mmProjBytesDownloaded ?? 0);
  return {
    progress: entry.progress,
    queued: entry.status === 'pending',
    bytes: total > 0 ? { downloaded, total } : undefined,
  };
}

// eslint-disable-next-line max-lines-per-function -- The screen owns startup, retry, network health and download handlers together.
export const ModelDownloadScreen: React.FC<Props> = ({ navigation }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [filesLoading, setFilesLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [initAttempt, setInitAttempt] = useState(0);
  const [recommendedModels, setRecommendedModels] = useState<typeof RECOMMENDED_MODELS>([]);
  const [modelFiles, setModelFiles] = useState<Record<string, ModelFile[]>>({});
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [importing, setImporting] = useState<string | null>(null);
  const goMainAfterAlert = useRef(false);
  const [connectingServerId, setConnectingServerId] = useState<string | null>(null);
  const [connectedServerId, setConnectedServerId] = useState<string | null>(null);
  const [reachableServerIds, setReachableServerIds] = useState<Set<string>>(new Set());
  const [isScanning, setIsScanning] = useState(false);
  const [isCheckingNetwork, setIsCheckingNetwork] = useState(true);
  const [showServerModal, setShowServerModal] = useState(false);
  const healthCheckGeneration = useRef(0);

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(1180);

  const { deviceInfo, setDeviceInfo, setModelRecommendation, downloadedModels } = useAppStore();
  const storeDownloads = useDownloadStore(s => s.downloads);
  const servers = useRemoteServerStore((s) => s.servers);
  const discoveredModels = useRemoteServerStore((s) => s.discoveredModels);

  // Init hardware + model recommendations
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setFilesLoading(true);
    setInitError(null);
    (async () => {
      try {
        const info = await hardwareService.getDeviceInfo();
        if (cancelled) return;
        setDeviceInfo(info);
        const rec = hardwareService.getModelRecommendation();
        if (cancelled) return;
        setModelRecommendation(rec);
        const ram = hardwareService.getTotalMemoryGB();
        // Same curated list as the Models screen, filtered to this device's RAM.
        const compat = recommendedModelsForDevice(ram);
        if (cancelled) return;
        setRecommendedModels(compat);
        // Show the screen right away; the download list fills in as each model's details arrive.
        setIsLoading(false);
        const soc = await hardwareService.getSoCInfo().catch(() => null);
        await fetchModelFiles(compat, {
          preferQ4_0: soc?.vendor === 'qualcomm',
          onEach: (id, f) => { if (!cancelled) setModelFiles((prev) => ({ ...prev, [id]: f })); },
        });
      } catch (error) {
        logger.error('Error initializing:', error);
        if (!cancelled) setInitError(error instanceof Error ? error.message : 'Could not read device information.');
      } finally {
        if (!cancelled) { setIsLoading(false); setFilesLoading(false); }
      }
    })();
    return () => { cancelled = true; };
  }, [setDeviceInfo, setModelRecommendation, initAttempt]);

  // Health-check persisted servers — only show reachable ones. Checks may overlap when a scan
  // adds a server while an automatic check is already running. Let them both finish, but only the
  // newest-started check may update the rendered list so an older failure cannot hide a newer success.
  const refreshServerHealth = useCallback(async (): Promise<{ ran: boolean; reachable: Set<string> }> => {
    const generation = ++healthCheckGeneration.current;
    setIsCheckingNetwork(true);
    const store = useRemoteServerStore.getState();
    const reachable = new Set<string>();
    await Promise.all(
      store.servers.map(async (server) => {
        try {
          const result = await remoteServerManager.testConnection(server.id);
          if (result.success) reachable.add(server.id);
        } catch (skippedError) { /* offline */ logIgnored('ModelDownloadScreen.tsx line 204')(skippedError); }
      }),
    );
    if (generation === healthCheckGeneration.current) {
      setReachableServerIds(reachable);
      setIsCheckingNetwork(false);
    }
    return { ran: true, reachable };
  }, []);

  useEffect(() => { refreshServerHealth(); }, [servers.length, refreshServerHealth]);

  // Scan network handler
  const handleScanNetwork = useCallback(async () => {
    setIsScanning(true);
    try {
      const discovered = await discoverLANServers();
      const store = useRemoteServerStore.getState();
      const existing = new Set(store.servers.map(s => s.endpoint.replace(/\/$/, '')));
      let added = 0;
      for (const d of discovered) {
        if (existing.has(d.endpoint.replace(/\/$/, ''))) continue;
        await remoteServerManager.addServer({ name: d.name, endpoint: d.endpoint, providerType: 'openai-compatible' });
        added += 1;
      }
      const { ran, reachable } = await refreshServerHealth();
      // The alert must AGREE with the rendered list: never claim "no servers" while one is present or
      // was just discovered. Show it only when the scan genuinely found nothing on the network — no
      // server discovered/added, none already listed, AND a real check ran (not short-circuited by the
      // in-flight auto-check) that found nothing reachable. If the check was skipped by the in-flight
      // guard, the auto-check that owns it will settle the reachable list, so we do not alert.
      const noServersPresent = added === 0 && useRemoteServerStore.getState().servers.length === 0;
      if (noServersPresent && ran && reachable.size === 0) {
        setAlertState(showAlert(
          'No Servers Found',
          'Make sure you\'re on the same WiFi network as your server and that it\'s running. The server shares its models with this phone over your network.',
          [
            { text: 'Dismiss', style: 'cancel' },
          ],
        ));
      }
    } catch (e) {
      logger.warn('[ModelDownload] Scan failed:', (e as Error).message);
      setAlertState(showAlert('Scan Failed', 'Could not scan your network. Make sure you are connected to WiFi.'));
    } finally {
      setIsScanning(false);
    }
  }, [refreshServerHealth]);

  // Cancel goes through the store: removing the entry by modelKey is the
  // single source of truth, and the native cancel cleans up the worker.
  const handleCancelDownload = async (modelId: string, fileName: string) => {
    const modelKey = makeModelKey(modelId, fileName);
    const entry = useDownloadStore.getState().downloads[modelKey];
    if (!entry) return;
    useDownloadStore.getState().remove(modelKey);
    try { await modelManager.cancelBackgroundDownload(entry.downloadId); } catch (skippedError) { /* ignore */ logIgnored('ModelDownloadScreen.tsx line 260')(skippedError); }
    if (entry.mmProjDownloadId) {
      try { await modelManager.cancelBackgroundDownload(entry.mmProjDownloadId); } catch (skippedError) { /* ignore */ logIgnored('ModelDownloadScreen.tsx line 262')(skippedError); }
    }
  };

  const handleDownload = async (modelId: string, file: ModelFile) => {
    // Same mechanism as the Models screen (startModelDownload) — guard, register, and
    // clear are shared; onboarding just surfaces the failure alert.
    await startModelDownload(modelId, file, {
      onError: (error) => setAlertState(showAlert('Download Failed', getUserFacingDownloadMessage(error.message))),
    });
  };

  const handleConnectServer = async (server: RemoteServer) => {
    setConnectingServerId(server.id);
    try {
      const result = await remoteServerManager.testConnection(server.id);
      if (!result.success) {
        setAlertState(showAlert('Connection Failed', result.error || 'Could not connect to server.'));
        return;
      }
      setConnectedServerId(server.id);
      const models = discoveredModels[server.id] || result.models || [];
      if (models.length === 0) {
        setAlertState(showAlert('Connected - No Models Found', `${server.name} is reachable but has no models loaded. Start a model in Ollama or LM Studio, then reconnect.`));
        return;
      }
      const textModel = models.find(m => !m.capabilities.supportsVision) || models[0];
      if (textModel) await remoteServerManager.setActiveRemoteTextModel(server.id, textModel.id);
      setAlertState(showAlert('Connected!', `${server.name} is ready with ${models.length} model${models.length === 1 ? '' : 's'}. You can start chatting now.`,
        [{ text: 'Continue', onPress: () => { setAlertState(hideAlert()); navigation.replace('Main'); } }]));
    } catch (e) { setAlertState(showAlert('Connection Failed', (e as Error).message)); }
    finally { setConnectingServerId(null); }
  };

  const handleServerSaved = useCallback(() => {
    setShowServerModal(false);
    refreshServerHealth();
  }, [refreshServerHealth]);

  const totalRamGB = hardwareService.getTotalMemoryGB();

  // Curated LiteRT models — Android-only. Offer a file when it FITS the RAM budget, OR when it is
  // over budget but carries a device-aware warning (e.g. Gemma 4 E4B): those download behind the
  // "Download anyway" confirm sheet (handleLiteRTDownload) rather than being silently hidden. An
  // over-budget file with NO warning stays hidden — there is no safe way to offer it. The decision
  // is the single owners (fileExceedsBudget + curatedLiteRTDownloadWarning), not a re-inlined budget
  // calc; hiding warnable files here made the warning branch dead code (#510). No HF fetch needed;
  // the files come straight from the curated registry with their download URLs baked in.
  const liteRTFiles = React.useMemo(
    () => (Platform.OS === 'android'
      ? buildCuratedLiteRTFiles().filter((f) =>
        !fileExceedsBudget(f.size, totalRamGB)
        || curatedLiteRTDownloadWarning(f.name, f.size, totalRamGB) !== null)
      : []),
    [totalRamGB],
  );

  const handleLiteRTDownload = (file: ModelFile) => {
    const proceed = () => handleDownload(LITERT_PARENT_ID, file);
    // Same DEVICE-AWARE decision the Models tab uses (curatedLiteRTDownloadWarning):
    // warn only when the file genuinely exceeds this device's RAM budget, never a
    // device-blind static flag. On a device where the model fits, no warning.
    const warning = curatedLiteRTDownloadWarning(file.name, file.size, totalRamGB);
    if (warning) {
      setAlertState(showAlert(
        warning.title,
        warning.message,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => setAlertState(hideAlert()) },
          { text: 'Download anyway', style: 'default', onPress: () => { setAlertState(hideAlert()); void proceed(); } },
        ],
      ));
      return;
    }
    void proceed();
  };

  // One best-fit trending model per family — shared with the Models screen's scoring.
  const trendingModelIds = React.useMemo(() => trendingModelIdsForDevice(totalRamGB), [totalRamGB]);

  const liveServers = servers.filter((s) => reachableServerIds.has(s.id));

  if (isLoading) return (
    <SafeAreaView style={styles.container}>
      <View testID="model-download-loading" style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Analyzing your device...</Text>
      </View>
    </SafeAreaView>
  );

  if (initError) return (
    <SafeAreaView style={styles.container}>
      <View testID="model-download-init-error" style={styles.loadingContainer}>
        <ErrorState
          message={`Atlantis could not read this device. ${initError}`}
          retry={{ label: 'Try again', onPress: () => setInitAttempt((attempt) => attempt + 1) }}
        />
      </View>
    </SafeAreaView>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View testID="model-download-screen" style={styles.container}>
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">Set Up Your AI</Text>
            <Text style={styles.subtitle}>
              Connect to a model server on your network, or download one to run directly on your device.
            </Text>
          </View>

          <View style={wide.isWide ? styles.columns : undefined}>
          <View style={wide.isWide ? styles.column : undefined}>
          <NetworkSection
            servers={liveServers}
            discoveredModels={discoveredModels}
            connectingServerId={connectingServerId}
            connectedServerId={connectedServerId}
            isCheckingNetwork={isCheckingNetwork}
            isScanning={isScanning}
            onConnectServer={handleConnectServer}
            onScanNetwork={handleScanNetwork}
            onAddManually={() => setShowServerModal(true)}
            colors={colors}
          />
          </View>
          <View style={wide.isWide ? styles.column : undefined}>

          <Text style={styles.sectionTitle} accessibilityRole="header">Download to Your Device</Text>

          <Card style={styles.deviceCard}>
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceLabel}>Your Device</Text>
              <Text style={styles.deviceValue}>{deviceInfo?.deviceModel}</Text>
            </View>
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceLabel}>Available Memory</Text>
              <Text style={styles.deviceValue}>{hardwareService.formatBytes(deviceInfo?.availableMemory || 0)}</Text>
            </View>
          </Card>

          {liteRTFiles.map((file, index) => {
            const modelKey = makeModelKey(LITERT_PARENT_ID, file.name);
            const progress = downloadProgressFor(storeDownloads[modelKey]);
            return (
              <React.Fragment key={file.name}>
                <ModelFitNotice sizeBytes={file.size} totalRamMB={totalRamGB * 1024} />
                <LiteRTModelCard
                  file={file}
                  index={index}
                  curatedEntry={getCuratedLiteRTEntry(file.name)}
                  progress={progress}
                  downloaded={downloadedModels.find(d => d.id === `${LITERT_PARENT_ID}/${file.name}`)}
                  totalRamGB={totalRamGB}
                  onDownload={() => handleLiteRTDownload(file)}
                  onCancel={() => handleCancelDownload(LITERT_PARENT_ID, file.name)}
                />
              </React.Fragment>
            );
          })}

          {filesLoading && !Object.keys(modelFiles).length && (
            <View style={styles.libraryLoadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.libraryLoadingText}>Finding models for your device...</Text>
            </View>
          )}
          {!filesLoading && !Object.keys(modelFiles).length && (
            <Text style={styles.libraryEmptyText}>
              Could not reach the model library (no internet?). You can import a model file from this device below, or skip and download later from the Models tab.
            </Text>
          )}
          {recommendedModels.filter((model) => modelFiles[model.id]?.length).map((model, index) => {
            const recFile = modelFiles[model.id][0];
            const modelKey = makeModelKey(model.id, recFile.name);
            const progress = downloadProgressFor(storeDownloads[modelKey]);
            return (
              <React.Fragment key={model.id}>
                <ModelFitNotice sizeBytes={recFile.size} totalRamMB={totalRamGB * 1024} />
                <RecommendedModelCard
                  model={model}
                  recFile={recFile}
                  index={index}
                  progress={progress}
                  downloaded={downloadedModels.find(d => d.id === `${model.id}/${recFile.name}`)}
                  totalRamGB={totalRamGB}
                  isTrending={trendingModelIds.has(model.id)}
                  onDownload={() => handleDownload(model.id, recFile)}
                  onCancel={() => handleCancelDownload(model.id, recFile.name)}
                />
              </React.Fragment>
            );
          })}

          {recommendedModels.length === 0 && liteRTFiles.length === 0 && <LimitedCompatibilityNotice colors={colors} />}
          </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Button
            title={importing ?? 'Import a model file from this device'}
            variant="secondary"
            disabled={!!importing}
            onPress={async () => {
              const ok = await quickImportModel({ setAlertState, setImportProgress: (p) => setImporting(p ? `Importing... ${Math.round(p.fraction * 100)}%` : null) });
              if (ok) goMainAfterAlert.current = true; // continue once the user has read the result
            }}
            testID="model-download-import"
          />
          <Button title="Skip for Now" variant="ghost" onPress={() => navigation.replace('Main')} testID="model-download-skip" />
        </View>

        <CustomAlert visible={alertState.visible} title={alertState.title} message={alertState.message} buttons={alertState.buttons} onClose={() => { setAlertState(hideAlert()); if (goMainAfterAlert.current) { goMainAfterAlert.current = false; navigation.replace('Main'); } }} />
        <RemoteServerModal visible={showServerModal} onClose={() => setShowServerModal(false)} onSave={handleServerSaved} />
      </View>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center' as const, alignItems: 'center' as const, gap: 16 },
  loadingText: { ...TYPOGRAPHY.body, color: colors.textSecondary, textAlign: 'center' as const },
  scrollView: { flex: 1 },
  columns: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.xl },
  column: { flex: 1, minWidth: 0 },
  content: { padding: 16, paddingBottom: 150 },
  header: { marginBottom: SPACING.xl },
  title: { ...TYPOGRAPHY.h2, color: colors.text, marginBottom: 8 },
  subtitle: { ...TYPOGRAPHY.body, color: colors.textSecondary, lineHeight: 24 },
  sectionTitle: { ...TYPOGRAPHY.h2, color: colors.text, marginBottom: SPACING.lg },
  deviceCard: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, marginBottom: SPACING.xl },
  deviceInfo: { flex: 1 },
  deviceLabel: { ...TYPOGRAPHY.meta, color: colors.textMuted, marginBottom: 4 },
  deviceValue: { ...TYPOGRAPHY.body, color: colors.text },
  libraryLoadingRow: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: 12 },
  libraryLoadingText: { color: colors.textSecondary, marginLeft: 10 },
  libraryEmptyText: { color: colors.textSecondary, paddingVertical: 12 },
  // Vertical padding is intentionally small: the ghost Button carries its own
  // paddingVertical and the SafeAreaView already insets the home-indicator area, so a
  // full 16 here stacked into an oversized gap below "Skip for Now".
  footer: { position: 'absolute' as const, bottom: 0, left: 0, right: 0, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border },
});
