/** Searchable preview before adding the skills from an imported pack: shows each requirement and lets the person exclude any. */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { Button } from '../components/Button';
import type { ParsedSkill } from './parseSkill';
import { skillActivationCheck } from './skillGate';
import { skillPermissionManifest, type SkillPermissionKind } from './skillValidation';

type Colors = ReturnType<typeof useTheme>['colors'];

const PERMISSION_LABEL: Record<SkillPermissionKind, string> = {
  'read-instructions': 'read instructions', execute: 'run commands', filesystem: 'use files', network: 'use network', send: 'send messages', payments: 'payments',
};

/** One plain line: whether the skill is ready, or the exact requirement it still needs. */
function packRequirement(skill: ParsedSkill): string {
  const gate = skillActivationCheck(skill);
  if (gate.allowed) return gate.capability.instructionOnly ? 'Instructions only; no extra setup needed.' : `Ready: ${gate.capability.explanation}`;
  const missing = gate.missing.length ? ` (${gate.missing.join(', ')})` : '';
  return `Requirement: ${gate.reason}${missing}`;
}

/** Adds some or all skills from an imported pack after a searchable review of each requirement. */
export function PackPreview({ pack, colors, onAdd, onCancel }: { pack: ParsedSkill[]; colors: Colors; onAdd: (skills: ParsedSkill[]) => void; onCancel: () => void }) {
  const [query, setQuery] = useState('');
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const q = query.trim().toLowerCase();
  const shown = pack.filter((skill) => !q || `${skill.name} ${skill.description}`.toLowerCase().includes(q));
  const selected = pack.filter((skill) => !excluded.has(skill.name));
  const toggle = (name: string) => setExcluded((previous) => {
    const next = new Set(previous);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  const kinds = Array.from(new Set(pack.flatMap((s) => skillPermissionManifest(s).map((permission) => permission.kind))));
  const allIncluded = selected.length === pack.length;
  const excludedText = excluded.size ? `${excluded.size} excluded.` : 'All are included.';
  const countText = shown.length ? `Showing ${shown.length} of ${pack.length} skills. ${excludedText}` : 'No skill matches your search.';
  return (
    <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="skill-pack-preview">
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{allIncluded ? `Add ${pack.length} skills?` : `Add ${selected.length} of ${pack.length} skills?`}</Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search these skills by name or what they do"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, styles.urlInput, { color: colors.text, borderColor: colors.border }]}
        accessibilityLabel="Search skills in this pack"
        testID="skill-pack-preview-search"
      />
      <Text style={[styles.meta, { color: colors.textMuted }]} testID="skill-pack-preview-count">{countText}</Text>
      {shown.map((s) => {
        const isExcluded = excluded.has(s.name);
        return (
          <View key={s.name} style={styles.packRow} testID={`skill-pack-preview-item-${s.name}`}>
            <TouchableOpacity
              style={styles.packToggle}
              onPress={() => toggle(s.name)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !isExcluded }}
              accessibilityLabel={`Include ${s.name} in this import`}
              testID={`skill-pack-preview-toggle-${s.name}`}
            >
              <Icon name={isExcluded ? 'square' : 'check-square'} size={20} color={isExcluded ? colors.textMuted : colors.primary} />
            </TouchableOpacity>
            <View style={styles.grow}>
              <Text style={[styles.meta, { color: colors.text }]}>/{s.name} — {s.description}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`skill-pack-preview-requirement-${s.name}`}>{packRequirement(s)}</Text>
            </View>
          </View>
        );
      })}
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Only instructions and reference text files are kept. A skill that needs a program, script or API key stays off until that requirement is ready.</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skill-pack-permissions">Permissions in this pack: {kinds.map((kind) => PERMISSION_LABEL[kind]).join(', ') || 'read instructions'}.</Text>
      <View style={styles.actions}>
        <Button title={allIncluded ? `Add all ${pack.length} skills` : `Add ${selected.length} of ${pack.length} skills`} disabled={!selected.length} onPress={() => onAdd(selected)} testID="skill-pack-add" />
        <Button title="Cancel" variant="ghost" onPress={onCancel} testID="skill-pack-cancel" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, minHeight: 120, textAlignVertical: 'top', fontSize: FONT_SIZE.compact },
  urlInput: { minHeight: 48, textAlignVertical: 'center' },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  packRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  packToggle: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  grow: { flex: 1 },
});
