/**
 * Studio hub: one place for the three local tools that work without any account or remote service:
 * the live artifact editor, the Memory hub and shared spaces. Every tab saves on this device.
 * Tabs that only showed "not configured" placeholder text (swarm, plugins, channels, coding, trust)
 * were removed so no screen opens on an empty panel.
 */
import React, { useEffect, useState } from 'react';
import { useWideLayout } from '../hooks/useWideLayout';
import { ScrollView, Text } from 'react-native';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { LiveArtifactEditor } from '../components/deliverables/LiveArtifactEditor';
import { MemoryHubScreen } from '../components/memoryHub/MemoryHubScreen';
import { SharedSpacePanel } from '../components/collaboration/SharedSpacePanel';
import { SharedSpaceService, createSharedSpaceStorage } from '../collaboration/sharedSpaceService';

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
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(1200);
  return (
    <ScrollView style={styles.fill} contentContainerStyle={[styles.content, wide.column]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
};

const Note: React.FC<{ text: string; testID?: string }> = ({ text, testID }) => {
  const styles = useThemedStyles(createStyles);
  return <Text testID={testID} style={styles.note}>{text}</Text>;
};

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

/** Tabs of the studio hub, exported so tests and the hub agree on the tab order. */
export const powerHubTabs = (): HubTab[] => [
  { id: 'deliverables', label: 'Artifacts', icon: 'layers', render: () => <ArtifactsTab /> },
  { id: 'spaces', label: 'Spaces', icon: 'users', render: () => <SpacesTab /> },
  { id: 'memory', label: 'Memory', icon: 'database', render: () => <MemoryTab /> },
];

export const PowerHubScreen: React.FC = () => (
  <HubScreen title="Studio & team hub" testID="power-hub" tabs={powerHubTabs()} />
);

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  fill: { backgroundColor: colors.background },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
});
