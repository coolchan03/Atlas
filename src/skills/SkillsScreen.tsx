import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY , FONT_SIZE } from '../constants';
import { Button } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { parseSkill, type ParsedSkill } from './parseSkill';
import type { SkillCapability } from './skillCapabilities';
import { evaluateSkillHealth, planSkillTools, skillHealthLine, type SkillHealth, type SkillHealthStatus } from './skillHealth';
import { skillPermissionManifest, type SkillPermissionKind } from './skillValidation';
import { useSkills, type Skill as InstalledSkill } from './skillsStore';
import { pickSkill, pickSkills, skillFromUrl } from './importSkill';
import { skillJobId, skillSteps } from './skillSteps';
import { useNavigation } from '@react-navigation/native';
import { SKILL_LIBRARY } from './library';
import { OWN_CATEGORY, SKILL_CATEGORIES, categoryOf, type SkillCategory } from './skillCategories';
import { EmptyState } from '../components/EmptyState';

type Colors = ReturnType<typeof useTheme>['colors'];

const PERMISSION_LABEL: Record<SkillPermissionKind, string> = {
  'read-instructions': 'read instructions', execute: 'run commands', filesystem: 'use files', network: 'use network', send: 'send messages', payments: 'payments',
};

function statusColor(status: SkillHealthStatus, colors: Colors): string {
  if (status === 'ready') return colors.success;
  if (status === 'recipe-only') return colors.textSecondary;
  return colors.error;
}

/** A plain warning that names the exact missing dependency. Never says a script-backed skill can run. */
function dependencyWarning(capability: SkillCapability): string {
  const parts: string[] = [];
  if (capability.missingPrograms.length) parts.push(`Expects ${capability.missingPrograms.join(', ')}, which Atlantis cannot run in this session.`);
  if (capability.scripts.length) parts.push(`Needs its own script (${capability.scripts.join(', ')}), which Atlantis does not install or run.`);
  if (capability.missingTools.length) parts.push(`Needs app tool ${capability.missingTools.join(', ')} in this chat.`);
  if (capability.missingMcp) parts.push(`Needs an MCP server connection (${capability.mcpServers.join(', ')}).`);
  return parts.join(' ');
}

function adapterSummary(capability: SkillCapability): string {
  return capability.adapters.map((adapter) => adapter.label).join(' + ');
}

/** Health details that the legacy dependency warning does not already say. */
function healthWarning(health: SkillHealth, capability: SkillCapability): string {
  if (health.recipeOnly) return 'Text recipe only: Atlantis follows the writing; no tool, program, script or MCP call runs for this skill.';
  const base = dependencyWarning(capability);
  const extra = health.reasons.filter((reason) => !base.includes(reason));
  return [base, ...extra].filter(Boolean).join(' ');
}

/** One skill: on/off when it is added, an Add button when it is only offered. Tap the name to read it. */
function SkillRow({ skill, installed, colors, onAdd, onRemove }: { skill: ParsedSkill; installed?: InstalledSkill; colors: Colors; onAdd: () => void; onRemove: () => void }) {
  const { setEnabled } = useSkills();
  const navigation = useNavigation<any>();
  const [open, setOpen] = useState(false);
  const steps = installed ? skillSteps(installed.body).length : 0;
  const health = evaluateSkillHealth(skill);
  const capability = health.capability;
  const warning = healthWarning(health, capability);
  const toolPlan = open ? planSkillTools(skill) : null;
  const permissions = open ? skillPermissionManifest(skill) : [];
  return (
    <View style={[styles.skill, { borderTopColor: colors.border }]} testID={installed ? `skill-${skill.name}` : undefined}>
      <View style={styles.row}>
        <TouchableOpacity style={styles.grow} onPress={() => setOpen((v) => !v)} accessibilityLabel={`Show ${skill.name}`}>
          <Text style={[styles.name, { color: colors.text }]}>/{skill.name}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={open ? undefined : 2}>{skill.description}</Text>
        </TouchableOpacity>
        {installed
          ? <Switch value={installed.enabled} onValueChange={(on) => setEnabled(skill.name, on)} testID={`skill-switch-${skill.name}`} />
          : <TouchableOpacity onPress={onAdd} testID={`library-skill-${skill.name}`} accessibilityLabel={`Add the ${skill.name} skill`}><Text style={{ color: colors.primary }}>Add</Text></TouchableOpacity>}
      </View>
      <Text style={[styles.meta, { color: statusColor(health.status, colors) }]} testID={`skill-status-${skill.name}`}>{health.statusLabel}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]} testID={`skill-adapter-${skill.name}`}>How it runs: {adapterSummary(capability)}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]} testID={`skill-health-${skill.name}`}>{skillHealthLine(health)}</Text>
      {!!warning && <Text style={[styles.warn, { color: colors.error }]} testID={`skill-missing-${skill.name}`}>{health.missingText ? `Missing: ${health.missingText}. ` : ''}{warning}</Text>}
      <Text style={[styles.meta, { color: colors.textMuted }]} testID={`skill-license-${skill.name}`}>License: {health.license.id ? `${health.license.id} (${health.license.allowlisted ? 'allowlisted' : 'not allowlisted'})` : 'not recorded'}.</Text>
      {steps > 0 && <TouchableOpacity onPress={() => navigation.navigate('Workflows', { job: skillJobId(skill.name) })} testID={`skill-steps-${skill.name}`} accessibilityRole="button"><Text style={{ color: colors.primary }}>Run it in {steps} steps</Text></TouchableOpacity>}
      {!!installed?.resources?.length && <Text style={[styles.meta, { color: colors.textSecondary }]}>{installed.resources.length} reference file{installed.resources.length === 1 ? '' : 's'} kept with it.</Text>}
      {open && (
        <View>
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`skill-adapter-detail-${skill.name}`}>{capability.adapters.map((adapter) => adapter.detail).join(' ')}</Text>
          {!!toolPlan && !!capability.tools.length && <Text style={[styles.meta, { color: colors.textMuted }]} testID={`skill-tool-plan-${skill.name}`}>{toolPlan.note}</Text>}
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`skill-permissions-${skill.name}`}>Permissions: {permissions.map((permission) => permission.detail).join(' ')}</Text>
          <Text style={[styles.instructions, { color: colors.text, borderColor: colors.border }]} selectable>{skill.body.slice(0, 3000)}{skill.body.length > 3000 ? '\n…' : ''}</Text>
          {!!installed && <TouchableOpacity onPress={onRemove} testID={`skill-remove-${skill.name}`} accessibilityLabel={`Remove ${skill.name}`}><Text style={{ color: colors.error }}>Remove this skill</Text></TouchableOpacity>}
        </View>
      )}
    </View>
  );
}

/** A group of skills with what it is for, and how many are on. Opens to show the skills. */
function CategoryCard({ category, skills, colors, onAdd, onRemove }: { category: SkillCategory; skills: InstalledSkill[]; colors: Colors; onAdd: (s: ParsedSkill) => void; onRemove: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const offered = SKILL_LIBRARY.filter((l) => category.names.includes(l.name) && !skills.some((s) => s.name === l.name));
  const on = skills.filter((s) => s.enabled).length;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <TouchableOpacity style={styles.row} onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`skill-category-${category.id}`}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>{category.title}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{category.hint}{on ? ` · ${on} on` : ''}</Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {open && skills.map((s) => <SkillRow key={s.name} skill={s} installed={s} colors={colors} onAdd={() => onAdd(s)} onRemove={() => onRemove(s.name)} />)}
      {open && offered.map((l) => <SkillRow key={l.name} skill={l} colors={colors} onAdd={() => onAdd(l)} onRemove={() => onRemove(l.name)} />)}
      {open && !skills.length && !offered.length && <Text style={[styles.meta, { color: colors.textMuted }]}>Nothing here yet.</Text>}
    </View>
  );
}

/**
 * Skills: reusable instructions in the open SKILL.md format (the one Claude uses). A skill is added after a preview;
 * Atlas then follows it when a message clearly fits its description, or when you type /skill-name. The text files that come with a skill
 * (references, examples) are kept, and only the parts a request is about are shown to the model; scripts are not run, and a skill that
 * depends on programs (curl, python) will only get its instructions followed.
 */
export const SkillsScreen: React.FC = () => {
  const { colors } = useTheme();
  const { skills, add, addMany, remove } = useSkills();
  const [pending, setPending] = useState<ParsedSkill | null>(null);
  const [pendingPack, setPendingPack] = useState<ParsedSkill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);

  const preview = (read: () => Promise<ParsedSkill | null> | ParsedSkill) => {
    setError(null);
    setPendingPack(null);
    Promise.resolve().then(read).then((s) => { if (s) setPending(s); }).catch((e) => setError(String(e?.message || e)));
  };
  /** A skill pack: a zip of many skills or several chosen SKILL.md files. One skill opens the usual single preview. */
  const previewPack = () => {
    setError(null);
    setPending(null);
    Promise.resolve().then(() => pickSkills()).then((pack) => {
      if (!pack) return;
      if (pack.skills.length === 1) setPending(pack.skills[0]);
      else setPendingPack(pack.skills);
    }).catch((e) => setError(String(e?.message || e)));
  };
  const confirmRemove = (name: string) => Alert.alert('Remove this skill?', `/${name}`, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => remove(name) },
  ]);
  const pendingHealth = pending ? evaluateSkillHealth(pending) : null;
  const pendingWarning = pendingHealth ? healthWarning(pendingHealth, pendingHealth.capability) : '';
  const pendingPermissions = pending ? skillPermissionManifest(pending) : [];
  const packPermissionKinds = pendingPack
    ? Array.from(new Set(pendingPack.flatMap((s) => skillPermissionManifest(s).map((permission) => permission.kind))))
    : [];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Skills" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          A skill tells Atlas how to do one kind of task. Open a group, add the ones you want and switch them on. Atlas can match a skill to your message, or use the Installed skills capability to choose and load one itself. You can also start a message with /skill-name. Each skill shows Recipe only, Needs setup, Needs sign-in, Needs approval, Ready or Unavailable, its license, the last live dry run and the runtime it uses.
        </Text>
        {!skills.length && <EmptyState icon="zap" title="No skills added yet" body="Open a group above, add the ones you want and switch them on." testID="skills-empty" />}

        {!!pending && (
          <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="skill-preview">
            <Text style={[styles.title, { color: colors.text }]}>Add /{pending.name}?</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{pending.description}</Text>
            {!!pendingHealth && (
              <Text style={[styles.meta, { color: statusColor(pendingHealth.status, colors) }]} testID="skill-preview-status">
                Status: {pendingHealth.statusLabel}. How it runs: {adapterSummary(pendingHealth.capability)}. {skillHealthLine(pendingHealth)}
              </Text>
            )}
            {!!pendingWarning && <Text style={[styles.warn, { color: colors.error }]} testID="skill-preview-warning">{pendingWarning}</Text>}
            {!!pendingHealth?.missingText && <Text style={[styles.meta, { color: colors.error }]} testID="skill-preview-missing">Missing: {pendingHealth.missingText}.</Text>}
            {!!pending.resources?.length && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skill-resources">Comes with {pending.resources.length} reference file{pending.resources.length === 1 ? '' : 's'}: {pending.resources.map((r) => r.name).join(', ')}.</Text>}
            <View testID="skill-permissions">
              <Text style={[styles.meta, { color: colors.text }]}>Permissions before adding</Text>
              {pendingPermissions.map((permission) => (
                <Text key={permission.kind} style={[styles.meta, { color: colors.textSecondary }]}>- {permission.detail}</Text>
              ))}
            </View>
            <Text style={[styles.instructions, { color: colors.text, borderColor: colors.border }]}>{pending.body.slice(0, 1200)}{pending.body.length > 1200 ? '\n…' : ''}</Text>
            <View style={styles.actions}>
              <Button title="Add skill" onPress={() => { add(pending); setPending(null); setPasted(''); setAdding(false); }} testID="skill-add" />
              <Button title="Cancel" variant="ghost" onPress={() => setPending(null)} testID="skill-cancel" />
            </View>
          </View>
        )}
        {!!pendingPack && (
          <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="skill-pack-preview">
            <Text style={[styles.title, { color: colors.text }]}>Add {pendingPack.length} skills?</Text>
            {pendingPack.slice(0, 12).map((s) => (
              <Text key={s.name} style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>/{s.name} — {s.description}</Text>
            ))}
            {pendingPack.length > 12 && <Text style={[styles.meta, { color: colors.textMuted }]}>and {pendingPack.length - 12} more.</Text>}
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Only the instructions and reference files are kept. Scripts in a skill are not run.</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skill-pack-permissions">
              Permissions in this pack: {packPermissionKinds.map((kind) => PERMISSION_LABEL[kind]).join(', ') || 'read instructions'}.
            </Text>
            <View style={styles.actions}>
              <Button title={`Add all ${pendingPack.length} skills`} onPress={() => { addMany(pendingPack); setPendingPack(null); setPasted(''); setAdding(false); }} testID="skill-pack-add" />
              <Button title="Cancel" variant="ghost" onPress={() => setPendingPack(null)} testID="skill-pack-cancel" />
            </View>
          </View>
        )}
        {!!error && <Text style={[styles.warn, { color: colors.error }]} testID="skill-error">{error}</Text>}

        {[...SKILL_CATEGORIES, OWN_CATEGORY].map((category) => {
          const mine = skills.filter((s) => categoryOf(s.name).id === category.id);
          if (category.id === OWN_CATEGORY.id && !mine.length) return null;
          return <CategoryCard key={category.id} category={category} skills={mine} colors={colors} onAdd={add} onRemove={confirmRemove} />;
        })}

        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <TouchableOpacity style={styles.row} onPress={() => setAdding((v) => !v)} accessibilityRole="button" testID="skill-add-own">
            <View style={styles.grow}>
              <Text style={[styles.title, { color: colors.text }]}>Add your own skill</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>From a SKILL.md file or pasted text. Only add skills you trust: their text steers the AI.</Text>
            </View>
            <Icon name={adding ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
          </TouchableOpacity>
          {adding && (
            <View style={styles.form}>
              <Button title="Choose a SKILL.md, a zip, or several files" onPress={() => preview(pickSkill)} testID="skill-choose" />
              <Button title="Import a skill pack (zip of many skills, or several SKILL.md files)" variant="outline" onPress={previewPack} testID="skill-pack-choose" />
              <Text style={[styles.meta, { color: colors.textMuted }]}>Or paste the text of a SKILL.md:</Text>
              <TextInput value={pasted} onChangeText={setPasted} multiline placeholder={'---\nname: my-skill\ndescription: When to use it\n---\nWhat to do…'} placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="skill-paste" autoCapitalize="none" />
              <Button title="Preview" variant="outline" disabled={!pasted.trim()} onPress={() => preview(() => parseSkill(pasted))} testID="skill-preview-button" />
              <Text style={[styles.meta, { color: colors.textMuted }]}>Or give the https:// address of a SKILL.md file (for example a raw GitHub link):</Text>
              <TextInput value={url} onChangeText={setUrl} placeholder="https://example.com/SKILL.md" placeholderTextColor={colors.textMuted}
                style={[styles.input, styles.urlInput, { color: colors.text, borderColor: colors.border }]} testID="skill-url" autoCapitalize="none" autoCorrect={false} />
              <Button title="Preview from address" variant="outline" disabled={!url.trim()} onPress={() => preview(() => skillFromUrl(url))} testID="skill-url-preview" />
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  meta: { ...TYPOGRAPHY.bodySmall },
  title: { ...TYPOGRAPHY.h3 },
  name: { ...TYPOGRAPHY.body },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  skill: { borderTopWidth: 1, paddingTop: SPACING.sm, gap: SPACING.sm },
  warn: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  instructions: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small, borderTopWidth: 1, paddingTop: SPACING.sm, marginVertical: SPACING.sm },
  input: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, minHeight: 120, textAlignVertical: 'top', fontSize: FONT_SIZE.compact },
  urlInput: { minHeight: 44, textAlignVertical: 'center' },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  form: { gap: SPACING.md },
});
