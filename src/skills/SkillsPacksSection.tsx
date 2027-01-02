/** Skills screen sections for the 15 bundled packs: installed pack skills and the pack browser. */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { Button } from '../components/Button';
import type { ParsedSkill } from './parseSkill';
import type { Skill as InstalledSkill } from './skillsStore';
import {
  BUNDLED_PACKS, bundledPackGroups, bundledPackSummary, isBundledPackSkill, packInfoForSkill,
  type BundledPackGroup, type BundledPackSummary,
} from './catalog';
import { skillsForThisBuild } from './skillsHere';
import { entryMatches, type SkillFilter } from './skillScreenFilter';

type Colors = ReturnType<typeof useTheme>['colors'];

/** Props the Skills screen's SkillRow accepts; passed as a component so this file has no circular import. */
export interface SkillRowProps {
  skill: ParsedSkill;
  installed?: InstalledSkill;
  colors: Colors;
  onAdd: () => void;
  onRemove: () => void;
  /** Test id prefix; the default keeps the existing skill- ids, and packed rows use pack-skill-. */
  idPrefix?: string;
  packTitle?: string;
}

type SkillRowComponent = React.ComponentType<SkillRowProps>;

const packFilterTitle = (title: string, count?: number): string => (count === undefined ? title : `${title} (${count})`);

const summaryText = (summary: BundledPackSummary): string =>
  `${summary.available} skills in ${summary.packs} packs work on this version. A pack skill that shares a name with a built-in skill uses its pack ID, such as bookkeeping/bank-reconciliation.`;

/** Skills in one pack that need their pack-qualified id because a built-in skill has the same plain name. */
const sharedNameSkill = (group: BundledPackGroup | undefined): ParsedSkill | undefined =>
  group?.skills.find((skill) => skill.name.includes('/'));

const packSourceLine = (pack?: string, source?: string): string => {
  const parts: string[] = [];
  if (pack) parts.push(`Bundled pack: ${pack}.`);
  if (source) parts.push(`Source: ${source}.`);
  return parts.join(' ');
};

const installedPackHint = (on: number): string => {
  const count = on ? ` · ${on} on` : '';
  return `Skills you added from the bundled packs${count}. Open to switch them on or off.`;
};

/** Installed skills that came from the bundled packs, shown in the installed area with their pack and source. */
export function InstalledPackCard({ skills, colors, onAdd, onRemove, SkillRowComponent, forceOpen = false }: {
  skills: InstalledSkill[]; colors: Colors; onAdd: (s: ParsedSkill) => void; onRemove: (name: string) => void;
  SkillRowComponent: SkillRowComponent; forceOpen?: boolean;
}) {
  const [userOpen, setUserOpen] = useState(false);
  const open = forceOpen || userOpen;
  const [limit, setLimit] = useState(25);
  const packSkills = useMemo(
    () => skills
      .filter((s) => isBundledPackSkill(s))
      .sort((a, b) => (packInfoForSkill(a)?.title ?? '').localeCompare(packInfoForSkill(b)?.title ?? '') || a.name.localeCompare(b.name)),
    [skills],
  );
  if (!packSkills.length) return null;
  const on = packSkills.filter((s) => s.enabled).length;
  const shown = packSkills.slice(0, limit);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="skill-installed-packs-card">
      <TouchableOpacity style={[styles.row, styles.tapRow]} onPress={() => setUserOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} testID="skill-installed-packs-toggle">
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>Bundled pack skills</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{installedPackHint(on)}</Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {open ? shown.map((s) => (
        <SkillRowComponent key={s.name} skill={s} installed={s} colors={colors} onAdd={() => onAdd(s)} onRemove={() => onRemove(s.name)} />
      )) : null}
      {open && packSkills.length > shown.length ? (
        <Button title={`Show more (${packSkills.length - shown.length} left)`} variant="outline" onPress={() => setLimit(packSkills.length)} testID="skill-installed-packs-more" />
      ) : null}
    </View>
  );
}

/** Search and add skills from the 15 bundled packs. Pack data loads only when this card is opened. */
export function BundledPacksSection({ skills, colors, retentionLimit, onAdd, onAddMany, onRemove, SkillRowComponent, externalQuery = '', globalFilter = 'all', forceOpen = false, onPackMatches }: {
  skills: InstalledSkill[]; colors: Colors; retentionLimit: number;
  onAdd: (s: ParsedSkill) => void; onAddMany: (skills: ParsedSkill[]) => void; onRemove: (name: string) => void;
  SkillRowComponent: SkillRowComponent; externalQuery?: string; globalFilter?: SkillFilter; forceOpen?: boolean;
  onPackMatches?: (matches: number | null, key: string) => void;
}) {
  const [userOpen, setUserOpen] = useState(false);
  const open = forceOpen || userOpen;
  const [loaded, setLoaded] = useState(false);
  const [groups, setGroups] = useState<BundledPackGroup[]>([]);
  const [summary, setSummary] = useState<BundledPackSummary | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const activeQuery = externalQuery.trim() ? externalQuery : search;
  const [packId, setPackId] = useState('all');
  const [reloadKey, setReloadKey] = useState(0);
  const [limit, setLimit] = useState(20);
  const installedByName = useMemo(() => new Map(skills.map((s) => [s.name, s] as const)), [skills]);

  useEffect(() => {
    if (!open || loaded) return undefined;
    let alive = true;
    setError('');
    const timer = setTimeout(() => {
      try {
        const nextGroups = bundledPackGroups().map((group) => ({ ...group, skills: skillsForThisBuild(group.skills) }));
        const nextSummary = { ...bundledPackSummary(), available: nextGroups.reduce((n, group) => n + group.skills.length, 0) };
        if (alive) { setGroups(nextGroups); setSummary(nextSummary); setLoaded(true); setError(''); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    }, 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, loaded, reloadKey]);

  useEffect(() => { setLimit(20); }, [activeQuery, packId, globalFilter]);

  const selectedGroup = loaded ? groups.find((group) => group.id === packId) : undefined;
  const results = useMemo(() => {
    if (!loaded) return [];
    const out: Array<{ skill: ParsedSkill; pack: BundledPackGroup }> = [];
    for (const group of groups) {
      if (packId !== 'all' && group.id !== packId) continue;
      for (const skill of group.skills) {
        if (!entryMatches({ skill, installed: installedByName.get(skill.name), packTitle: group.title }, activeQuery, globalFilter)) continue;
        out.push({ skill, pack: group });
      }
    }
    return out;
  }, [loaded, groups, packId, activeQuery, globalFilter, installedByName]);

  const resultsKey = `${externalQuery}\u0000${globalFilter}`;
  useEffect(() => {
    onPackMatches?.(loaded ? results.length : null, resultsKey);
  }, [loaded, results.length, resultsKey, onPackMatches]);

  const confirmAddAll = (group: BundledPackGroup) => {
    Alert.alert(
      `Add all ${group.skills.length} skills from ${group.title}?`,
      `They are added as instructions. A skill that needs a program, script or key stays off. Your active list holds up to ${retentionLimit} skills; extra skills move to Archive.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: `Add ${group.skills.length} skills`, onPress: () => onAddMany(group.skills) },
      ],
    );
  };

  const shown = results.slice(0, limit);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="skill-packs-card">
      <TouchableOpacity style={[styles.row, styles.tapRow]} onPress={() => setUserOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} testID="skill-packs-toggle">
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>Bundled packs</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Search and add skills from ${BUNDLED_PACKS.length} skill packs that come with Atlantis.`}</Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {open ? (
        <View style={styles.form}>
          {!externalQuery.trim() ? (
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search bundled packs by skill name or what it does"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search bundled packs"
              style={[styles.input, styles.urlInput, { color: colors.text, borderColor: colors.border }]}
              testID="skill-pack-search"
            />
          ) : null}
          <View style={styles.chipRow}>
            <Button title="All packs" variant="outline" size="small" active={packId === 'all'} onPress={() => setPackId('all')} testID="skill-pack-filter-all" />
            {BUNDLED_PACKS.map((pack) => {
              const group = loaded ? groups.find((item) => item.id === pack.id) : undefined;
              return (
                <Button key={pack.id} title={packFilterTitle(pack.title, group?.skills.length)} variant="outline" size="small"
                  active={packId === pack.id} onPress={() => setPackId(pack.id)} testID={`skill-pack-filter-${pack.id}`} />
              );
            })}
          </View>
          {!loaded && !error ? <Text style={[styles.meta, { color: colors.textMuted }]} testID="skill-pack-loading">Loading bundled packs…</Text> : null}
          {error ? (
            <>
              <Text style={[styles.warn, { color: colors.error }]} testID="skill-pack-load-error">{error}</Text>
              <Button title="Try again" variant="outline" onPress={() => { setError(''); setReloadKey((value) => value + 1); }} testID="skill-pack-retry" />
            </>
          ) : null}
          {loaded && summary ? (
            <>
              <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skill-pack-summary">{summaryText(summary)}</Text>
              {selectedGroup && selectedGroup.skills.length > 0 ? (
                <Button title={`Add all ${selectedGroup.skills.length} skills from ${selectedGroup.title}`} variant="outline"
                  onPress={() => confirmAddAll(selectedGroup)} testID={`skill-pack-add-all-${selectedGroup.id}`} />
              ) : null}
              {packId !== 'all' && sharedNameSkill(selectedGroup) ? (
                <Text style={[styles.meta, { color: colors.textMuted }]} testID="skill-pack-qualified-note">
                  {`This pack's /${sharedNameSkill(selectedGroup)!.name.split('/')[1]} skill shares a name with a built-in skill, so it is listed as /${sharedNameSkill(selectedGroup)!.name}.`}
                </Text>
              ) : null}
              <Text style={[styles.meta, { color: colors.textMuted }]} testID="skill-pack-count">
                {results.length ? `Showing ${shown.length} of ${results.length} skill${results.length === 1 ? '' : 's'}.` : (activeQuery.trim() ? 'No bundled pack skill matches your search.' : 'No bundled pack skill matches this filter.')}
              </Text>
              {shown.map(({ skill, pack }) => (
                <SkillRowComponent key={skill.name} skill={skill} installed={installedByName.get(skill.name)} colors={colors}
                  onAdd={() => onAdd(skill)} onRemove={() => onRemove(skill.name)} idPrefix="pack-skill" packTitle={pack.title} />
              ))}
              {results.length > shown.length ? (
                <Button title={`Show more (${results.length - shown.length} left)`} variant="outline" onPress={() => setLimit((value) => value + 20)} testID="skill-pack-more" />
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export { packSourceLine };

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  tapRow: { minHeight: 48, justifyContent: 'center' },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
  warn: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  input: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, minHeight: 120, textAlignVertical: 'top', fontSize: FONT_SIZE.compact },
  urlInput: { minHeight: 48, textAlignVertical: 'center' },
  form: { gap: SPACING.md },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
});
