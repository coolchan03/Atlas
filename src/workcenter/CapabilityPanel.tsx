/** Actual capability and privacy state for this device and model (audit H10, AG-014). Never lists tools this build cannot use as ready. */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { currentTarget } from '../platform/featureSupport';
import type { BuildTarget, OperationId } from '../platform/capabilities';
import { toolOperations } from '../platform/toolAvailability';
import { agentModeScope } from '../platform/agentScope';
import {
  RUNTIME_READINESS_LABEL, capabilityRuntimeFor, readRuntimeFacts, runtimeFactsFor,
  runtimeTrackedOperations, type RuntimeCapability, type RuntimeCapabilityFacts,
} from '../platform/runtimeTruth';
import { liveCapabilities } from './capabilities';

const OPERATION_LABEL: Partial<Record<OperationId, string>> = {
  microphone: 'Microphone',
  camera: 'Camera',
  location: 'Location',
  'device-calendar': 'Phone calendar',
  'speech-to-text': 'Speech recognition',
  'text-to-speech': 'Text to speech',
  'ocr-engine': 'OCR engine',
  'screen-control': 'Screen control',
  shell: 'Shell commands',
  database: 'Database browser',
  'desktop-tools': 'Desktop tools',
  'desktop-local-api': 'Local API',
  'telegram-bridge': 'Telegram bridge',
};

function toolLine(label: string, tools: string[]): string {
  if (tools.length === 0) return `${label}: none`;
  const shown = tools.slice(0, 8).join(', ');
  return `${label} (${tools.length}): ${shown}${tools.length > 8 ? ', ...' : ''}`;
}

function tri(value: boolean | null): string {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return 'not checked';
}

function supportLabel(value: RuntimeCapability['platformSupport']): string {
  if (value === 'full') return 'supported on this build';
  if (value === 'partial') return 'partial; needs setup or a check';
  return 'not supported on this build';
}

type ReadinessTone = 'ready' | 'warning' | 'error' | 'muted';

function toneFor(status: RuntimeCapability['runtimeStatus']): ReadinessTone {
  if (status === 'ready') return 'ready';
  if (status === 'degraded') return 'error';
  if (status === 'not-checked' || status === 'unavailable') return 'muted';
  return 'warning';
}

function lastSuccessText(value: string | null): string {
  return value ? `Last success: ${value}.` : 'Last success: not recorded yet.';
}

function runtimeRows(target: BuildTarget, facts: Partial<Record<OperationId, RuntimeCapabilityFacts>>): RuntimeCapability[] {
  return runtimeTrackedOperations(target).map((operation) => capabilityRuntimeFor(operation, target, facts[operation]));
}

/** Hide a tool from the permission list until every platform operation it needs is ready now on this device. */
function readyTools(
  tools: string[], target: BuildTarget, facts: Partial<Record<OperationId, RuntimeCapabilityFacts>>,
): string[] {
  return tools.filter((tool) => toolOperations(tool).every((operation) =>
    capabilityRuntimeFor(operation, target, facts[operation]).readyNow));
}

function useRuntimeFacts(
  target: BuildTarget,
  fixed: Partial<Record<OperationId, RuntimeCapabilityFacts>> | undefined,
): Partial<Record<OperationId, RuntimeCapabilityFacts>> {
  const [facts, setFacts] = useState<Partial<Record<OperationId, RuntimeCapabilityFacts>>>(() => fixed ?? runtimeFactsFor(target));
  useEffect(() => {
    if (fixed) { setFacts(fixed); return undefined; }
    let alive = true;
    setFacts(runtimeFactsFor(target));
    void readRuntimeFacts(target)
      .then((live) => { if (alive) setFacts(live); })
      .catch(() => undefined);
    // A screen can stay open after a permission or OCR probe; re-check the stored last-success history on mount only.
    return () => { alive = false; };
  }, [fixed, target]);
  return facts;
}

function RuntimeTruthSection({ target, facts, colors }: {
  target: BuildTarget;
  facts: Partial<Record<OperationId, RuntimeCapabilityFacts>>;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  const rows = runtimeRows(target, facts);
  if (rows.length === 0) return null;
  const colorFor = (tone: ReadinessTone): string => {
    if (tone === 'ready') return colors.success;
    if (tone === 'warning') return colors.warning;
    if (tone === 'error') return colors.error;
    return colors.textMuted;
  };
  return (
    <View style={styles.section} testID="capability-runtime-section">
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Runtime status on this device</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        Platform support alone is not enough. These states also check installation, permission, probes and recent results; they are not a hardware test.
      </Text>
      {rows.map((row) => (
        <View key={row.operation} style={[styles.row, { borderColor: colors.border }]} testID={`capability-runtime-${row.operation}`}>
          <View style={styles.rowHead}>
            <Text style={[styles.rowName, { color: colors.text }]}>{OPERATION_LABEL[row.operation] ?? row.operation}</Text>
            <Text
              style={[styles.meta, { color: colorFor(toneFor(row.runtimeStatus)) }]}
              testID={`capability-runtime-status-${row.operation}`}
            >
              {RUNTIME_READINESS_LABEL[row.runtimeStatus]}
            </Text>
          </View>
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`capability-runtime-reason-${row.operation}`}>
            {row.runtimeReason}
          </Text>
          <Text style={[styles.meta, { color: colors.textMuted }]} testID={`capability-runtime-detail-${row.operation}`}>
            Platform support: {supportLabel(row.platformSupport)}. Installed: {tri(row.installed)}. Permission: {tri(row.permissionGranted)}. {lastSuccessText(row.lastSuccessAt)}
          </Text>
        </View>
      ))}
    </View>
  );
}

export interface CapabilityPanelProps {
  /** Fixed build for tests or embeds; the live build is read when omitted. */
  target?: BuildTarget;
  /** Fixed runtime facts for tests or embeds; live facts are read when omitted. */
  facts?: Partial<Record<OperationId, RuntimeCapabilityFacts>>;
}

export const CapabilityPanel: React.FC<CapabilityPanelProps> = ({ target: fixedTarget, facts: fixedFacts }) => {
  const { colors } = useTheme();
  // Re-render when the active model or a server changes.
  useAppStore((state) => state.loadedTextModelId);
  useRemoteServerStore((state) => state.activeRemoteTextModelId);
  const target = fixedTarget ?? currentTarget();
  const caps = liveCapabilities();
  const facts = useRuntimeFacts(target, fixedFacts);
  const scope = agentModeScope(target);
  const rows = runtimeRows(target, facts);
  const readyOperations = new Set(rows.filter((row) => row.readyNow).map((row) => row.operation));
  const pendingSetup = caps.needsSetup.filter((entry) => !readyOperations.has(entry.operation as OperationId));
  const permissions = {
    read: readyTools(caps.permissions.read, target, facts),
    modify: readyTools(caps.permissions.modify, target, facts),
    execute: readyTools(caps.permissions.execute, target, facts),
    send: readyTools(caps.permissions.send, target, facts),
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="capability-panel">
      <Text style={[styles.title, { color: colors.text }]}>What this device can do</Text>
      <Text style={[styles.meta, { color: colors.text }]} testID="capability-model">{caps.model.label}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-privacy">{caps.model.privacy}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Works offline: {caps.offlineReady.join('; ')}.</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-connected">
        {caps.connected.length
          ? `Connected accounts: ${caps.connected.map((entry) => entry.label).join('; ')}.`
          : 'Connected accounts: none.'}
      </Text>
      {caps.limitations.map((line) => (
        <Text key={line} style={[styles.meta, { color: colors.textSecondary }]}>Limit: {line}</Text>
      ))}
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-agent-scope">
        Agent mode scope: {scope.summary}
      </Text>
      {caps.platformOnly.length > 0 && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-unavailable">
          Not available on this build: {caps.platformOnly.slice(0, 10).join(', ')}{caps.platformOnly.length > 10 ? ', ...' : ''}.
        </Text>
      )}
      {caps.unavailableOperations.length > 0 && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-unavailable-operations">
          Platform features not available: {caps.unavailableOperations.join(', ')}.
        </Text>
      )}
      {pendingSetup.map((entry) => (
        <Text key={entry.operation} style={[styles.meta, { color: colors.textSecondary }]} testID={`capability-needs-setup-${entry.operation}`}>
          Needs setup ({entry.operation}): {entry.reason} {entry.action}
        </Text>
      ))}
      <RuntimeTruthSection target={target} facts={facts} colors={colors} />
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-permissions">
        {toolLine('Can read', permissions.read)}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{toolLine('Can change', permissions.modify)}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{toolLine('Can run', permissions.execute)}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{toolLine('Can send', permissions.send)}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  section: { gap: SPACING.xs, marginTop: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  rowName: { ...TYPOGRAPHY.bodySmall, flexShrink: 1 },
});
