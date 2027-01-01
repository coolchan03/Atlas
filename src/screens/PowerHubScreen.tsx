/**
 * Power hub: one place for the swarm monitor, plugin and integration hub, channels and connectors,
 * coding parity, live editable artifacts, the Memory hub, shared spaces and the trust center.
 * Live services are not faked: panels show honest empty states until real runners or accounts are connected.
 * Local artifacts, memories, shared spaces, integration records and swarm checkpoints save on this device.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SwarmMonitorPanel } from '../components/swarm/SwarmMonitorPanel';
import { IntegrationHubPanel } from '../components/integrations/IntegrationHubPanel';
import { ConnectorCatalogPanel } from '../components/connectors/ConnectorCatalogPanel';
import { CodingParityPanel } from '../components/coding/CodingParityPanel';
import { LiveArtifactEditor } from '../components/deliverables/LiveArtifactEditor';
import { MemoryHubScreen } from '../components/memoryHub/MemoryHubScreen';
import { SharedSpacePanel } from '../components/collaboration/SharedSpacePanel';
import { TrustCenterPanel } from '../components/collaboration/TrustCenterPanel';
import { SwarmRuntime, type SwarmCheckpointStorage, type SwarmExecutor, type SwarmRunConfig } from '../swarm';
import { AsyncStoragePluginStorage, PluginRegistry } from '../plugins/registry';
import { DEFAULT_MARKETPLACE_CATALOG } from '../plugins/marketplace';
import { AsyncStorageIntegrationHubStorage, IntegrationHub } from '../integrations/hub/registry';
import type { InstalledPlugin } from '../plugins/types';
import type { IntegrationRecord } from '../integrations/hub/types';
import { SharedSpaceService, createSharedSpaceStorage } from '../collaboration/sharedSpaceService';

const SWARM_CHECKPOINT_STORAGE: SwarmCheckpointStorage = {
  save: (key, value) => AsyncStorage.setItem(key, value),
  load: (key) => AsyncStorage.getItem(key),
  remove: (key) => AsyncStorage.removeItem(key),
};

const SWARM_CONFIG: SwarmRunConfig = {
  tasks: [{ id: 'waiting', title: 'No task scheduled', prompt: 'Wait for a task scheduled from this app.' }],
  agents: [{ id: 'local-agent', name: 'Local agent', prompt: 'Wait for a task scheduled from this app.', allowedTools: [] }],
};

/** This hub has no model executor. A task that reaches it fails clearly instead of pretending to run. */
const SWARM_EXECUTOR: SwarmExecutor = {
  execute: async () => { throw new Error('No model executor is configured for this swarm.'); },
};

let localSwarmRuntime: SwarmRuntime | undefined;

function getLocalSwarmRuntime(): SwarmRuntime {
  if (!localSwarmRuntime) {
    localSwarmRuntime = new SwarmRuntime(SWARM_CONFIG, SWARM_EXECUTOR, {
      storage: SWARM_CHECKPOINT_STORAGE,
      checkpointKey: 'atlas-swarm-powerhub-v1',
    });
  }
  return localSwarmRuntime;
}

/** Saves shared spaces after every successful local change, including invitation hash updates. */
class PersistentSharedSpaceService extends SharedSpaceService {
  private saveSoon(): void { void this.persist().catch(() => undefined); }
  override createSpace(...args: Parameters<SharedSpaceService['createSpace']>) {
    const result = super.createSpace(...args); this.saveSoon(); return result;
  }
  override updateSpace(...args: Parameters<SharedSpaceService['updateSpace']>) {
    const result = super.updateSpace(...args); this.saveSoon(); return result;
  }
  override deleteSpace(...args: Parameters<SharedSpaceService['deleteSpace']>) {
    super.deleteSpace(...args); this.saveSoon();
  }
  override setMemberRole(...args: Parameters<SharedSpaceService['setMemberRole']>) {
    const result = super.setMemberRole(...args); this.saveSoon(); return result;
  }
  override removeMember(...args: Parameters<SharedSpaceService['removeMember']>) {
    super.removeMember(...args); this.saveSoon();
  }
  override createInvitation(...args: Parameters<SharedSpaceService['createInvitation']>) {
    const result = super.createInvitation(...args); this.saveSoon(); return result;
  }
  override revokeInvitation(...args: Parameters<SharedSpaceService['revokeInvitation']>) {
    const result = super.revokeInvitation(...args); this.saveSoon(); return result;
  }
  override acceptInvitation(...args: Parameters<SharedSpaceService['acceptInvitation']>) {
    const result = super.acceptInvitation(...args); this.saveSoon(); return result;
  }
  override addComment(...args: Parameters<SharedSpaceService['addComment']>) {
    const result = super.addComment(...args); this.saveSoon(); return result;
  }
  override resolveThread(...args: Parameters<SharedSpaceService['resolveThread']>) {
    const result = super.resolveThread(...args); this.saveSoon(); return result;
  }
  override importSnapshot(...args: Parameters<SharedSpaceService['importSnapshot']>) {
    const result = super.importSnapshot(...args); this.saveSoon(); return result;
  }
}

const TabScroll: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colors } = useTheme();
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
};

function Note({ text, testID }: { text: string; testID?: string }) {
  const { colors } = useTheme();
  return <Text testID={testID} style={[styles.note, { color: colors.textSecondary }]}>{text}</Text>;
}

function SwarmTab() {
  const runtime = useMemo(getLocalSwarmRuntime, []);
  return (
    <TabScroll>
      <Note testID="powerhub-swarm-note" text="Local swarm runtime monitor. No model executor is configured in this hub, so the waiting task is not run automatically. Checkpoints save on this device." />
      <SwarmMonitorPanel runtime={runtime} />
    </TabScroll>
  );
}

function IntegrationsTab() {
  const registry = useMemo(() => new PluginRegistry({ storage: new AsyncStoragePluginStorage(), trustedKeys: {} }), []);
  const hub = useMemo(() => new IntegrationHub({ storage: new AsyncStorageIntegrationHubStorage() }), []);
  const [installed, setInstalled] = useState<InstalledPlugin[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([registry.load(), hub.load()])
      .then(([plugins, records]) => { if (alive) { setInstalled(plugins); setIntegrations(records); } })
      .catch((error) => { if (alive) setNotice(`Could not load saved integrations: ${error instanceof Error ? error.message : String(error)}`); });
    return () => { alive = false; };
  }, [registry, hub]);

  const toggle = useCallback((integrationId: string, enabled: boolean) => {
    const result = hub.setEnabled(integrationId, enabled);
    if (!result.ok) { setNotice(result.reason); return; }
    setNotice('');
    setIntegrations(hub.listIntegrations());
    void hub.save().catch((error) => setNotice(`Could not save integrations: ${error instanceof Error ? error.message : String(error)}`));
  }, [hub]);

  return (
    <TabScroll>
      <Note testID="powerhub-integrations-note" text="Plugins and integration records save on this device. Signed plugin installs need trusted signer keys; none are configured in this build, so no marketplace package is marked verified." />
      {notice ? <Note testID="powerhub-integrations-notice" text={notice} /> : null}
      <IntegrationHubPanel
        installed={installed}
        marketplace={DEFAULT_MARKETPLACE_CATALOG}
        integrations={integrations}
        onToggle={toggle}
      />
    </TabScroll>
  );
}

function ChannelsTab() {
  return (
    <TabScroll>
      <Note testID="powerhub-channels-note" text="No channel or connector account is connected here. Sign in and save permissions before a channel or connector shows as ready." />
      <ConnectorCatalogPanel />
    </TabScroll>
  );
}

function CodingTab() {
  return (
    <TabScroll>
      <Note testID="powerhub-coding-note" text="No repository, Git runner, pull request provider or CI runner is configured here. Empty results stay empty until a real run is connected." />
      <CodingParityPanel worktrees={[]} />
    </TabScroll>
  );
}

function ArtifactsTab() {
  return (
    <TabScroll>
      <Note testID="powerhub-artifacts-note" text="Edit live documents, sheets, slides and dashboards. Save keeps them on this device." />
      <LiveArtifactEditor />
    </TabScroll>
  );
}

function MemoryTab() {
  return (
    <TabScroll>
      <Note testID="powerhub-memory-note" text="The Memory hub keeps editable entries on this device and exports redacted JSON." />
      <MemoryHubScreen />
    </TabScroll>
  );
}

function SpacesTab() {
  const [service, setService] = useState<SharedSpaceService | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const storage = createSharedSpaceStorage();
    storage.load()
      .then((state) => {
        if (!alive) return;
        setService(new PersistentSharedSpaceService({ storage, initialState: state }));
      })
      .catch((loadError) => {
        if (alive) setError(`Could not load shared spaces: ${loadError instanceof Error ? loadError.message : String(loadError)}`);
      });
    return () => { alive = false; };
  }, []);
  return (
    <TabScroll>
      <Note testID="powerhub-spaces-note" text="Shared spaces are local-first. Roles, invitations, comments and activity save on this device." />
      {error ? <Note testID="powerhub-spaces-error" text={error} /> : null}
      {service ? <SharedSpacePanel service={service} /> : <Note testID="powerhub-spaces-loading" text="Loading local spaces…" />}
    </TabScroll>
  );
}

function TrustTab() {
  return (
    <TabScroll>
      <Note testID="powerhub-trust-note" text="Device evidence and performance numbers appear only when real recorded data is passed in. None is available in this screen." />
      <TrustCenterPanel />
    </TabScroll>
  );
}

/** Tabs of the Power hub, exported so tests and the hub agree on the tab order. */
export const powerHubTabs = (): HubTab[] => [
  { id: 'swarm', label: 'Swarm', icon: 'cpu', render: () => <SwarmTab /> },
  { id: 'integrations', label: 'Plugins', icon: 'package', render: () => <IntegrationsTab /> },
  { id: 'channels', label: 'Channels', icon: 'message-square', render: () => <ChannelsTab /> },
  { id: 'coding', label: 'Coding', icon: 'code', render: () => <CodingTab /> },
  { id: 'deliverables', label: 'Artifacts', icon: 'layers', render: () => <ArtifactsTab /> },
  { id: 'memory', label: 'Memory', icon: 'database', render: () => <MemoryTab /> },
  { id: 'spaces', label: 'Spaces', icon: 'users', render: () => <SpacesTab /> },
  { id: 'trust', label: 'Trust', icon: 'shield', render: () => <TrustTab /> },
];

export const PowerHubScreen: React.FC = () => (
  <HubScreen title="Swarm & team hub" testID="power-hub" tabs={powerHubTabs()} />
);

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  note: { ...TYPOGRAPHY.bodySmall },
});
