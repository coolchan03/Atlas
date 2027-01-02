import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { CopyButton } from '../CopyButton';
import type { AdminPolicy, IdentityStatusSummary } from '../../admin/types';
import { EMPTY_ADMIN_POLICY, normalizeAdminPolicy } from '../../admin/policy';
import { buildAdminAuditExport } from '../../admin/auditExport';
import {
  PERFORMANCE_KINDS, performanceKindLabel, summarizePerformanceSamples, type PerformanceSummary,
} from '../../admin/performance';
import {
  TRUST_PLATFORMS, dataHandlingLines, permissionSummaryLines, policyStatusLines, releaseReadinessSummary, trustIdentityStatus,
  type ReleaseReadiness, type TrustPlatform,
} from '../../collaboration/trust';
import type { SpaceActivity } from '../../collaboration/types';

type Colors = ReturnType<typeof useTheme>['colors'];

function platformLabel(platform: TrustPlatform): string {
  if (platform === 'android') return 'Android';
  if (platform === 'windows') return 'Windows';
  return 'Web';
}

function Section({ title, testID, children, colors }: { title: string; testID?: string; children: React.ReactNode; colors: Colors }) {
  return (
    <View style={[styles.section, { borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {testID ? <Text testID={testID} style={[styles.note, { color: colors.textSecondary }]}>{children}</Text> : children}
    </View>
  );
}

function identityLine(label: string, state: string, message: string): string {
  return `${label}: ${state}. ${message}`;
}

function evidenceLine(input: { label: string; state: string; note: string; version: string | null }): string {
  const versionText = input.version ? ` Version: ${input.version}.` : '';
  return `${input.label}: ${input.state} — ${input.note}${versionText}`;
}

function measuredLine(input: { label: string; count: number; mean: string; p50: string; p95: string }): string {
  const samples = input.count === 1 ? 'sample' : 'samples';
  return `${input.label}: ${input.count} ${samples}, mean ${input.mean} ms, p50 ${input.p50} ms, p95 ${input.p95} ms`;
}

export interface TrustCenterPanelProps {
  policy?: AdminPolicy;
  evidence?: Partial<Record<TrustPlatform, unknown>>;
  performance?: PerformanceSummary;
  identity?: IdentityStatusSummary;
  auditEntries?: readonly SpaceActivity[];
  now?: number;
}

/** Trust center: permissions, policy, data handling, evidence and performance, with honest empty states. */
export function TrustCenterPanel({
  policy: policyInput = EMPTY_ADMIN_POLICY, evidence, performance, identity: identityInput, auditEntries = [], now = Date.now(),
}: TrustCenterPanelProps) {
  const { colors } = useTheme();
  const policy = normalizeAdminPolicy(policyInput);
  const readiness: ReleaseReadiness = releaseReadinessSummary(evidence);
  const identity = identityInput ?? trustIdentityStatus();
  const perf = performance ?? summarizePerformanceSamples([]);
  const auditText = buildAdminAuditExport(auditEntries, policy, now);
  const measuredLines = PERFORMANCE_KINDS.flatMap((kind) => {
    const stats = perf.kinds[kind];
    if (!stats) return [];
    return [measuredLine({ label: performanceKindLabel(kind), count: stats.count, mean: stats.meanMs.toFixed(1), p50: stats.medianMs.toFixed(1), p95: stats.p95Ms.toFixed(1) })];
  });
  return (
    <View testID="trust-center" style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Trust center</Text>
      <Section title="Policy status" testID="trust-policy-status" colors={colors}>{policyStatusLines(policy).join('\n')}</Section>
      <Section title="Permissions and roles" testID="trust-permissions" colors={colors}>{permissionSummaryLines().join('\n')}</Section>
      <Section title="Data handling" testID="trust-data-handling" colors={colors}>{dataHandlingLines(policy).join('\n')}</Section>
      <Section title="Identity" colors={colors}>
        <Text testID="trust-identity-sso" style={[styles.note, { color: colors.textSecondary }]}>{identityLine('SSO', identity.sso, identity.messages.sso)}</Text>
        <Text testID="trust-identity-scim" style={[styles.note, { color: colors.textSecondary }]}>{identityLine('SCIM', identity.scim, identity.messages.scim)}</Text>
      </Section>
      <Section title="Device evidence (read only)" colors={colors}>
        {TRUST_PLATFORMS.map((platform) => {
          const summary = readiness.platforms[platform];
          const details = evidenceLine({ label: platformLabel(platform), state: summary.state, note: summary.note, version: summary.version });
          return <Text key={platform} testID={`trust-evidence-${platform}`} style={[styles.note, { color: colors.textSecondary }]}>{details}</Text>;
        })}
        <Text testID="trust-evidence-note" style={[styles.note, { color: colors.textSecondary }]}>{readiness.note}</Text>
      </Section>
      <Section title="Performance (measured samples only)" colors={colors}>
        <View testID="trust-performance-summary">
          {perf.measured ? (
            <Text testID="trust-performance-measured" style={[styles.note, { color: colors.textSecondary }]}>{measuredLines.join('\n')}</Text>
          ) : (
            <Text testID="trust-performance-empty" style={[styles.note, { color: colors.textSecondary }]}>No measured samples yet. Atlas does not invent performance numbers.</Text>
          )}
        </View>
      </Section>
      <Section title="Audit export" colors={colors}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>Admin audit export includes policy settings and redacted activity only.</Text>
        <CopyButton text={auditText} label="Copy audit export" testID="trust-audit-copy" />
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.md },
  title: { ...TYPOGRAPHY.h2 },
  section: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
});
