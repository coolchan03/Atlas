/** One skill row, its details, readiness checks and preview card. Split out to keep SkillsScreen within the line limit. */
import React, { useState } from 'react';
import { Alert, Linking, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { Button } from '../components/Button';
import { useNavigation } from '@react-navigation/native';
import { SkillChatAction } from './SkillChatAction';
import { type ParsedSkill } from './parseSkill';
import type { SkillCapability } from './skillCapabilities';
import { evaluateSkillHealth, planSkillTools, skillHealthLine, type SkillHealth, type SkillHealthStatus } from './skillHealth';
import { skillKeyLink, skillActivationCheck, type SkillActivationCheck } from './skillGate';
import { skillPermissionManifest } from './skillValidation';
import { useSkills, type Skill as InstalledSkill } from './skillsStore';
import { skillJobId, skillSteps } from './skillSteps';
import { useAcceptanceStore } from '../acceptance/store';
import { runSkillReadinessCheck } from '../acceptance/probes';
import { currentTarget } from '../platform/featureSupport';
import { checkSkillProgramsWithConsent, type ProgramCheckOutcome } from './skillSetup';
import { canCheckProgramsOnHost, probeProgramWithHost, useProgramChecks } from './programChecks';
import { dependencyWarning } from './dependencyWarning';
import { packInfoForSkill } from './catalog';
import { packSourceLine, type SkillRowProps } from './SkillsPacksSection';

type Colors = ReturnType<typeof useTheme>['colors'];

function statusColor(status: SkillHealthStatus, colors: Colors): string {
  if (status === 'ready') return colors.success;
  if (status === 'recipe-only') return colors.textSecondary;
  return colors.error;
}

/** Health details that the legacy dependency warning does not already say. */
function healthWarning(health: SkillHealth, capability: SkillCapability): string {
  if (health.recipeOnly) return '';
  const base = dependencyWarning(capability);
  const extra = health.reasons.filter((reason) => !base.includes(reason));
  return [base, ...extra].filter(Boolean).join(' ');
}

function activationWarning(health: SkillHealth, gate: SkillActivationCheck): string {
  const base = healthWarning(health, gate.capability);
  return gate.allowed ? base : (base || gate.reason);
}

function adapterSummary(capability: SkillCapability): string {
  return capability.adapters.map((adapter) => adapter.label).join(' + ');
}

/** A clickable link to get the API key a blocked skill needs. Only known https pages are shown. */
function KeyLink({ skill, colors, idPrefix = 'skill' }: { skill: ParsedSkill; colors: Colors; idPrefix?: string }) {
  const link = skillKeyLink(skill);
  if (!link) return null;
  const open = () => { void Promise.resolve(Linking.openURL(link.url)).catch(() => undefined); };
  return (
    <TouchableOpacity
      onPress={open}
      style={styles.linkButton}
      accessibilityRole="link"
      accessibilityLabel={`Get API key for ${skill.name}`}
      testID={`${idPrefix}-key-link-${skill.name}`}
    >
      <Icon name="external-link" size={16} color={colors.primary} />
      <Text style={[styles.linkText, { color: colors.primary }]}>Get API key ({link.name})</Text>
    </TouchableOpacity>
  );
}

function SkillControl({ skill, installed, colors, allowed, idPrefix = 'skill' }: { skill: ParsedSkill; installed: InstalledSkill; colors: Colors; allowed: boolean; idPrefix?: string }) {
  const { setEnabled } = useSkills();
  const on = installed.enabled && allowed;
  return (
    <View style={styles.switchWrap}>
      <Switch
        value={on}
        disabled={!allowed}
        onValueChange={(next) => setEnabled(skill.name, next)}
        trackColor={{ false: colors.border, true: `${colors.primary}80` }}
        thumbColor={on ? colors.primary : colors.textMuted}
        accessibilityLabel={`${skill.name} skill`}
        accessibilityState={{ checked: on, disabled: !allowed }}
        testID={`${idPrefix}-switch-${skill.name}`}
      />
    </View>
  );
}

/** On/off control shown inside the open details, so a skill can be turned off (or on) while it is being read. */
function SkillDetailsControl({ skill, installed, colors, idPrefix }: { skill: ParsedSkill; installed: InstalledSkill; colors: Colors; idPrefix: string }) {
  const setEnabled = useSkills((state) => state.setEnabled);
  const gate = skillActivationCheck(skill);
  const value = installed.enabled && gate.allowed;
  return (
    <View style={styles.row} testID={`${idPrefix}-details-control-${skill.name}`}>
      <Text style={[styles.meta, styles.grow, { color: colors.textSecondary }]}>
        {installed.enabled ? 'This skill is on. Turn it off to stop using it.' : 'This skill is off. Turn it on to use it when it fits.'}
      </Text>
      <Switch
        value={value}
        disabled={!gate.allowed}
        onValueChange={(next) => setEnabled(skill.name, next)}
        trackColor={{ false: colors.border, true: `${colors.primary}80` }}
        thumbColor={value ? colors.primary : colors.textMuted}
        accessibilityLabel={`${skill.name} skill`}
        accessibilityState={{ checked: value, disabled: !gate.allowed }}
        testID={`${idPrefix}-details-switch-${skill.name}`}
      />
    </View>
  );
}

/** The step runner entry for an installed skill; only offered when the skill is on and its requirements are ready. */
function SkillStepsAction({ skill, installed, steps, colors, idPrefix }: { skill: ParsedSkill; installed: InstalledSkill; steps: number; colors: Colors; idPrefix: string }) {
  const navigation = useNavigation<any>();
  const gate = skillActivationCheck(skill);
  if (installed.enabled && gate.allowed) {
    return (
      <TouchableOpacity style={styles.tapRow} onPress={() => navigation.navigate('Workflows', { job: skillJobId(skill.name) })} testID={`${idPrefix}-steps-${skill.name}`} accessibilityRole="button">
        <Text style={[styles.linkText, { color: colors.primary }]}>Run it in {steps} steps</Text>
      </TouchableOpacity>
    );
  }
  return (
    <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-steps-off-${skill.name}`}>
      {gate.allowed ? `Turn this skill on to run it in ${steps} steps.` : `This skill needs its requirement before it can run in ${steps} steps.`}
    </Text>
  );
}

function SkillDetails({ skill, installed, colors, health, open, onRemove, onProgramsUpdated, idPrefix = 'skill' }: { skill: ParsedSkill; installed?: InstalledSkill; colors: Colors; health: SkillHealth; open: boolean; onRemove: () => void; onProgramsUpdated: () => void; idPrefix?: string }) {
  const [openResource, setOpenResource] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkingReadiness, setCheckingReadiness] = useState(false);
  const [readinessText, setReadinessText] = useState('');
  const [readinessFailed, setReadinessFailed] = useState(false);
  const [programOutcome, setProgramOutcome] = useState<ProgramCheckOutcome | null>(null);
  const recordPrograms = useProgramChecks((state) => state.record);
  const recordReceipt = useAcceptanceStore((state) => state.record);
  if (!open) return null;
  const canCheckPrograms = canCheckProgramsOnHost() && health.setup.missingPrograms.length > 0;
  const checkPrograms = async () => {
    setChecking(true);
    try {
      const outcome = await checkSkillProgramsWithConsent({ plan: health.setup, consent: true, platform: currentTarget(), probe: probeProgramWithHost });
      setProgramOutcome(outcome);
      recordPrograms(outcome.results);
      if (outcome.results.some((result) => result.status === 'present')) onProgramsUpdated();
    } catch (error) {
      setProgramOutcome({ allowed: false, reason: error instanceof Error ? error.message : String(error), results: [] });
    } finally {
      setChecking(false);
    }
  };
  const askToCheckPrograms = () => {
    Alert.alert(
      'Check programs with consent?',
      `Atlantis will ask Windows where these programs are: ${health.setup.missingPrograms.join(', ')}. It does not install or run anything.`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Check', onPress: () => { void checkPrograms(); } }],
    );
  };
  const checkReadiness = async () => {
    setCheckingReadiness(true);
    setReadinessFailed(false);
    try {
      const receipt = await runSkillReadinessCheck({ skill, runtime: { platform: currentTarget() } });
      recordReceipt(receipt);
      setReadinessText(`Readiness receipt: ${receipt.status}. ${receipt.postcondition.detail}`);
    } catch (error) {
      setReadinessFailed(true);
      setReadinessText(`Readiness check failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setCheckingReadiness(false);
    }
  };
  const toolPlan = planSkillTools(skill);
  const permissions = skillPermissionManifest(skill);
  const capability = health.capability;
  return (
    <View>
      {installed ? <SkillDetailsControl skill={skill} installed={installed} colors={colors} idPrefix={idPrefix} /> : null}
      {!capability.instructionOnly && <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${idPrefix}-adapter-detail-${skill.name}`}>{capability.adapters.map((adapter) => adapter.detail).join(' ')}</Text>}
      {!!capability.tools.length && <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-tool-plan-${skill.name}`}>{toolPlan.note}</Text>}
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${idPrefix}-permissions-${skill.name}`}>Permissions: {permissions.map((permission) => permission.detail).join(' ')}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${idPrefix}-setup-${skill.name}`}>Kind: {health.executionLabel}. {health.setup.note}</Text>
      {health.setup.scripts.map((item, index) => (
        <View key={item.path} testID={`${idPrefix}-script-${skill.name}-${index}`}>
          <Text style={[styles.meta, { color: item.bundled ? colors.textSecondary : colors.error }]}>Script: {item.path}. {item.note}</Text>
          {item.resourceName ? (
            <TouchableOpacity style={styles.tapRow} onPress={() => setOpenResource((name) => name === item.resourceName ? null : item.resourceName || null)} accessibilityRole="button" testID={`${idPrefix}-script-open-${skill.name}`}>
              <Text style={[styles.linkText, { color: colors.primary }]}>{openResource === item.resourceName ? 'Hide script text' : item.runnable ? 'View script text' : 'View script text (not run)'}</Text>
            </TouchableOpacity>
          ) : null}
          {item.resourceName && openResource === item.resourceName ? (
            <Text style={[styles.instructions, { color: colors.text, borderColor: colors.border }]} selectable testID={`${idPrefix}-script-text-${skill.name}`}>
              {(skill.resources ?? []).find((resource) => resource.name === item.resourceName)?.text.slice(0, 3000) ?? ''}
            </Text>
          ) : null}
        </View>
      ))}
      {health.setup.needsConsentToCheckPrograms ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${idPrefix}-program-setup-${skill.name}`}>
          {canCheckPrograms
            ? 'These programs are not verified yet. Check them only after you agree; Atlantis does not install programs by itself.'
            : 'Program checks need your explicit consent in the Windows app. Atlantis does not install programs by itself.'}
        </Text>
      ) : null}
      {canCheckPrograms ? (
        <TouchableOpacity style={styles.tapRow} onPress={askToCheckPrograms} disabled={checking} accessibilityRole="button"
          accessibilityState={{ disabled: checking }} testID={`${idPrefix}-program-check-${skill.name}`}>
          <Text style={[styles.linkText, { color: colors.primary }]}>{checking ? 'Checking programs…' : 'Check programs with consent'}</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity style={styles.tapRow} onPress={() => { void checkReadiness(); }} disabled={checkingReadiness} accessibilityRole="button"
        accessibilityState={{ disabled: checkingReadiness }} testID={`${idPrefix}-readiness-check-${skill.name}`}>
        <Text style={[styles.linkText, { color: colors.primary }]}>{checkingReadiness ? 'Checking readiness…' : 'Check readiness'}</Text>
      </TouchableOpacity>
      {!!readinessText && <Text style={[styles.meta, { color: readinessFailed ? colors.error : colors.textSecondary }]} testID={`${idPrefix}-readiness-result-${skill.name}`}>{readinessText}</Text>}
      {programOutcome ? (
        <View testID={`${idPrefix}-program-result-${skill.name}`} accessibilityRole="alert">
          <Text style={[styles.meta, { color: programOutcome.allowed ? colors.textSecondary : colors.error }]}>{programOutcome.reason}</Text>
          {programOutcome.results.map((result) => (
            <Text key={result.name} style={[styles.meta, { color: result.status === 'present' ? colors.success : colors.error }]}
              testID={`${idPrefix}-program-result-${skill.name}-${result.name}`}>{`${result.name}: ${result.status}. ${result.detail}`}</Text>
          ))}
          {programOutcome.results.some((result) => result.status === 'present') ? (
            <Text style={[styles.meta, { color: colors.textMuted }]}>Program status updated. Turn this skill off and on again if it was off.</Text>
          ) : null}
        </View>
      ) : null}
      <Text style={[styles.instructions, { color: colors.text, borderColor: colors.border }]} selectable>{skill.body.slice(0, 3000)}{skill.body.length > 3000 ? '\n…' : ''}</Text>
      {installed ? (
        <TouchableOpacity style={styles.tapRow} onPress={onRemove} testID={`${idPrefix}-remove-${skill.name}`} accessibilityRole="button" accessibilityLabel={`Remove ${skill.name}`}>
          <Text style={[styles.linkText, { color: colors.error }]}>Remove this skill</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function skillRowReceipts(receipts: ReturnType<typeof useAcceptanceStore.getState>['receipts'], name: string) {
  return Object.fromEntries(receipts
    .filter((r) => r.kind === 'skill' && r.targetId === name && (r.status === 'pass' || r.status === 'fail'))
    .slice(-1)
    .map((r) => [name, { status: r.status === 'pass' ? 'pass' as const : 'fail' as const, at: r.finishedAt, reference: r.id, detail: r.postcondition.detail }]));
}

function rowTestId(name: string, installed: InstalledSkill | undefined, idPrefix: string): string | undefined {
  if (idPrefix !== 'skill') return `${idPrefix}-row-${name}`;
  return installed ? `skill-${name}` : undefined;
}

function addButtonTestId(name: string, idPrefix: string): string {
  return idPrefix === 'skill' ? `library-skill-${name}` : `${idPrefix}-add-${name}`;
}

function fullActivationWarning(health: SkillHealth, gate: SkillActivationCheck): string {
  const base = activationWarning(health, gate);
  const missing = gate.missing.join(', ');
  return missing && !base.includes(missing) ? `Missing: ${missing}. ${base}`.trim() : base;
}

function packAndSource(skill: ParsedSkill, packTitle?: string): { pack?: string; source?: string } {
  const pack = packTitle ?? packInfoForSkill(skill)?.title;
  const source = skill.source && skill.source !== 'Atlantis built-in skill library' ? skill.source : undefined;
  return { pack, source };
}

/** One skill: on/off when added, Add when it is only offered. Tap the name to read it. */
export function SkillRow({ skill, installed, colors, onAdd, onRemove, idPrefix = 'skill', packTitle }: SkillRowProps) {
  const [open, setOpen] = useState(false);
  const [, setProgramRevision] = useState(0);
  const steps = installed ? skillSteps(installed.body).length : 0;
  const receipts = useAcceptanceStore((state) => state.receipts);
  const health = evaluateSkillHealth(skill, { receipts: skillRowReceipts(receipts, skill.name) });
  const gate = skillActivationCheck(skill);
  const warning = fullActivationWarning(health, gate);
  const summary = gate.capability.instructionOnly ? 'Text instructions only; nothing is run.' : skillHealthLine(health);
  const { pack, source } = packAndSource(skill, packTitle);
  const sourceLine = packSourceLine(pack, source);
  const rowTestID = rowTestId(skill.name, installed, idPrefix);
  const addTestID = addButtonTestId(skill.name, idPrefix);
  return (
    <View style={[styles.skill, { borderTopColor: colors.border }]} testID={rowTestID}>
      <View style={styles.row}>
        <TouchableOpacity style={[styles.grow, styles.tapRow]} onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={`Show ${skill.name}`} accessibilityState={{ expanded: open }}>
          <Text style={[styles.name, { color: colors.text }]}>/{skill.name}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={open ? undefined : 2}>{skill.description}</Text>
        </TouchableOpacity>
        {installed ? <SkillControl skill={skill} installed={installed} colors={colors} allowed={gate.allowed} idPrefix={idPrefix} />
          : <TouchableOpacity style={styles.addButton} onPress={onAdd} testID={addTestID} accessibilityRole="button" accessibilityLabel={`Add the ${skill.name} skill`}><Text style={[styles.linkText, { color: colors.primary }]}>Add</Text></TouchableOpacity>}
      </View>
      <Text style={[styles.meta, { color: statusColor(health.status, colors) }]} testID={`${idPrefix}-status-${skill.name}`}>{health.statusLabel}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-class-${skill.name}`}>Kind: {health.executionLabel}</Text>
      {!gate.capability.instructionOnly && <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-adapter-${skill.name}`}>How it runs: {adapterSummary(gate.capability)}</Text>}
      <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-health-${skill.name}`}>{summary}</Text>
      {!!warning && <Text style={[styles.warn, { color: colors.error }]} testID={`${idPrefix}-missing-${skill.name}`}>{warning}</Text>}
      {!gate.allowed && <KeyLink skill={skill} colors={colors} idPrefix={idPrefix} />}
      {!gate.allowed && installed ? <Text style={[styles.meta, { color: colors.textMuted }]}>This skill stays off until its requirement is ready.</Text> : null}
      <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-license-${skill.name}`}>License: {health.license.id ? `${health.license.id} (${health.license.allowlisted ? 'allowlisted' : 'not allowlisted'})` : 'not recorded'}.</Text>
      {sourceLine ? (
        <Text style={[styles.meta, { color: colors.textMuted }]} testID={`${idPrefix}-source-${skill.name}`}>{sourceLine}</Text>
      ) : null}
      {installed?.enabled && gate.allowed ? <SkillChatAction name={skill.name} testID={`${idPrefix}-chat-${skill.name}`} /> : null}
      {steps > 0 && installed ? <SkillStepsAction skill={skill} installed={installed} steps={steps} colors={colors} idPrefix={idPrefix} /> : null}
      {!!installed?.resources?.length && <Text style={[styles.meta, { color: colors.textSecondary }]}>{installed.resources.length} reference file{installed.resources.length === 1 ? '' : 's'} kept with it.</Text>}
      <SkillDetails skill={skill} installed={installed} colors={colors} health={health} open={open} onRemove={onRemove} idPrefix={idPrefix}
        onProgramsUpdated={() => setProgramRevision((value) => value + 1)} />
    </View>
  );
}

export function PendingPreview({ pending, colors, onAdd, onCancel }: { pending: ParsedSkill; colors: Colors; onAdd: () => void; onCancel: () => void }) {
  const health = evaluateSkillHealth(pending);
  const gate = skillActivationCheck(pending);
  const warning = activationWarning(health, gate);
  const permissions = skillPermissionManifest(pending);
  const statusLine = health.capability.instructionOnly ? 'Text instructions only.' : skillHealthLine(health);
  return (
    <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="skill-preview">
      <Text style={[styles.title, { color: colors.text }]}>Add /{pending.name}?</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{pending.description}</Text>
      <Text style={[styles.meta, { color: statusColor(health.status, colors) }]} testID="skill-preview-status">Status: {health.statusLabel}. {statusLine}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]} testID="skill-preview-class">Kind: {health.executionLabel}.</Text>
      {!!warning && <Text style={[styles.warn, { color: colors.error }]} testID="skill-preview-warning">{warning}</Text>}
      {!!health.missingText && <Text style={[styles.meta, { color: colors.error }]} testID="skill-preview-missing">Missing: {health.missingText}.</Text>}
      {!gate.allowed && <KeyLink skill={pending} colors={colors} />}
      {!gate.allowed && <Text style={[styles.meta, { color: colors.textMuted }]}>It can be added, but it stays off until its requirement is ready.</Text>}
      {!!pending.resources?.length && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skill-resources">Comes with {pending.resources.length} reference file{pending.resources.length === 1 ? '' : 's'}: {pending.resources.map((r) => r.name).join(', ')}.</Text>}
      <View testID="skill-permissions">
        <Text style={[styles.meta, { color: colors.text }]}>Permissions before adding</Text>
        {permissions.map((permission) => (
          <Text key={permission.kind} style={[styles.meta, { color: colors.textSecondary }]}>- {permission.detail}</Text>
        ))}
      </View>
      <Text style={[styles.instructions, { color: colors.text, borderColor: colors.border }]}>{pending.body.slice(0, 1200)}{pending.body.length > 1200 ? '\n…' : ''}</Text>
      <View style={styles.actions}>
        <Button title="Add skill" onPress={onAdd} testID="skill-add" />
        <Button title="Cancel" variant="ghost" onPress={onCancel} testID="skill-cancel" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  tapRow: { minHeight: 48, justifyContent: 'center' },
  meta: { ...TYPOGRAPHY.bodySmall },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  name: { ...TYPOGRAPHY.body, fontWeight: '400' },
  skill: { borderTopWidth: 1, paddingTop: SPACING.sm, gap: SPACING.sm },
  warn: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  instructions: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small, borderTopWidth: 1, paddingTop: SPACING.sm, marginVertical: SPACING.sm },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  addButton: { minHeight: 48, minWidth: 64, justifyContent: 'center', alignItems: 'center' },
  switchWrap: { minHeight: 48, minWidth: 52, justifyContent: 'center', alignItems: 'center' },
  linkButton: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 48 },
  linkText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
});
