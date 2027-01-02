import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { ScreenHeader } from '../components/ScreenHeader';
import { PackPreview } from './SkillsPackPreview';
export { PackPreview } from './SkillsPackPreview';
import { parseSkill, type ParsedSkill } from './parseSkill';
import { skillActivationCheck } from './skillGate';
import { useSkills, type Skill as InstalledSkill } from './skillsStore';
import { pickSkill, pickSkills, skillFromUrl } from './importSkill';
import { SKILL_LIBRARY } from './library';
import { runsOnThisBuild, skillsForThisBuild } from './skillsHere';
import { OWN_CATEGORY, SKILL_CATEGORIES, categoryOf, type SkillCategory } from './skillCategories';
import { isBundledPackSkill } from './catalog';
import { BundledPacksSection, InstalledPackCard } from './SkillsPacksSection';
import { SkillsArchiveSection } from './SkillsArchiveSection';
import { SkillsFilterBar } from './SkillsFilterBar';
import { SkillsSetupSection } from './SkillsSetupSection';
import { PendingPreview, SkillRow } from './SkillsSkillRow';
import {
  collectSetupNeeded, entryMatches, filterSetupNeeded, skillFilterActive,
  type SkillFilter, type SkillScreenEntry,
} from './skillScreenFilter';

type Colors = ReturnType<typeof useTheme>['colors'];

/** A group of skills with what it is for, and how many are on. Opens to show the skills. */
function CategoryCard({ category, installed, allInstalled, colors, onAdd, onRemove, query, filter }: {
  category: SkillCategory; installed: InstalledSkill[]; allInstalled: InstalledSkill[]; colors: Colors;
  onAdd: (s: ParsedSkill) => void; onRemove: (name: string) => void; query: string; filter: SkillFilter;
}) {
  const [userOpen, setUserOpen] = useState(false);
  const filtering = skillFilterActive(query, filter);
  const offered = skillsForThisBuild(SKILL_LIBRARY).filter((item) => category.names.includes(item.name) && !allInstalled.some((s) => s.name === item.name));
  const installedRows = filtering ? installed.filter((s) => entryMatches({ skill: s, installed: s }, query, filter)) : installed;
  const offeredRows = filtering ? offered.filter((item) => entryMatches({ skill: item }, query, filter)) : offered;
  const on = installed.filter((s) => s.enabled && skillActivationCheck(s).allowed).length;
  const open = filtering ? true : userOpen;
  if (filter === 'needs-setup') return null;
  if (filtering && !installedRows.length && !offeredRows.length) return null;
  const matching = installedRows.length + offeredRows.length;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <TouchableOpacity style={[styles.row, styles.tapRow]} onPress={() => setUserOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={`${category.title} skills`} accessibilityState={{ expanded: open }} testID={`skill-category-${category.id}`}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>{category.title}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {category.hint}{on ? ` · ${on} on` : ''}{filtering ? ` · ${matching} matching` : ''}
          </Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {open ? installedRows.map((s) => <SkillRow key={s.name} skill={s} installed={s} colors={colors} onAdd={() => onAdd(s)} onRemove={() => onRemove(s.name)} />) : null}
      {open ? offeredRows.map((item) => <SkillRow key={item.name} skill={item} colors={colors} onAdd={() => onAdd(item)} onRemove={() => onRemove(item.name)} />) : null}
      {open && !installedRows.length && !offeredRows.length ? <Text style={[styles.meta, { color: colors.textMuted }]}>Nothing here yet.</Text> : null}
    </View>
  );
}

interface AddOwnProps {
  colors: Colors; adding: boolean; pasted: string; url: string;
  onToggle: () => void; onPaste: (text: string) => void; onUrl: (text: string) => void; onPick: () => void; onPickPack: () => void; onPreview: () => void; onPreviewUrl: () => void;
}

function AddOwnCard({ colors, adding, pasted, url, onToggle, onPaste, onUrl, onPick, onPickPack, onPreview, onPreviewUrl }: AddOwnProps) {
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <TouchableOpacity style={[styles.row, styles.tapRow]} onPress={onToggle} accessibilityRole="button" accessibilityLabel="Add your own skill" accessibilityState={{ expanded: adding }} testID="skill-add-own">
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>Add your own skill</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>From a SKILL.md file or pasted text. Only add skills you trust: their text steers the AI.</Text>
        </View>
        <Icon name={adding ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {adding ? (
        <View style={styles.form}>
          <Button title="Choose a SKILL.md, a zip, or several files" onPress={onPick} testID="skill-choose" />
          <Button title="Import a skill pack (zip of many skills, or several SKILL.md files)" variant="outline" onPress={onPickPack} testID="skill-pack-choose" />
          <Text style={[styles.meta, { color: colors.textMuted }]}>Or paste the text of a SKILL.md:</Text>
          <TextInput value={pasted} onChangeText={onPaste} multiline placeholder={'---\nname: my-skill\ndescription: When to use it\n---\nWhat to do…'} placeholderTextColor={colors.textMuted}
            accessibilityLabel="Skill text" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="skill-paste" autoCapitalize="none" />
          <Button title="Preview" variant="outline" disabled={!pasted.trim()} onPress={onPreview} testID="skill-preview-button" />
          <Text style={[styles.meta, { color: colors.textMuted }]}>Or give the https:// address of a SKILL.md file (for example a raw GitHub link):</Text>
          <TextInput value={url} onChangeText={onUrl} placeholder="https://example.com/SKILL.md" placeholderTextColor={colors.textMuted}
            accessibilityLabel="Skill file address" style={[styles.input, styles.urlInput, { color: colors.text, borderColor: colors.border }]} testID="skill-url" autoCapitalize="none" autoCorrect={false} />
          <Button title="Preview from address" variant="outline" disabled={!url.trim()} onPress={onPreviewUrl} testID="skill-url-preview" />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Skills: plain text instructions in the open SKILL.md format. A skill changes how the model thinks, reasons or writes;
 * it does not add new abilities. Tools do the outside work, such as web search, a calculator or files. A skill that
 * needs something missing (an API key, a program, a script or a server) stays off with a plain reason.
 */
export const SkillsScreen: React.FC = () => {
  const { colors } = useTheme();
  const { skills: stored, retention, add, addMany, remove } = useSkills();
  // A built-in skill this version cannot run is left out here. The person's own skills are always listed.
  const skills = stored.filter((s) => !(isBundledPackSkill(s) || SKILL_LIBRARY.some((l) => l.name === s.name)) || runsOnThisBuild(s));
  const [pending, setPending] = useState<ParsedSkill | null>(null);
  const [pendingPack, setPendingPack] = useState<ParsedSkill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [packMatches, setPackMatches] = useState<{ key: string; count: number | null } | null>(null);
  const filterKey = `${query}\u0000${filter}`;
  const onPackMatches = useCallback((count: number | null, key: string) => setPackMatches({ count, key }), []);
  const packMatchCount = packMatches?.key === filterKey ? packMatches.count : null;
  const packSearchActive = query.trim() !== '';

  const preview = (read: () => Promise<ParsedSkill | null> | ParsedSkill) => {
    setError(null);
    setPending(null);
    setPendingPack(null);
    Promise.resolve().then(read).then((s) => { if (s) setPending(s); }).catch((e) => setError(String(e?.message || e)));
  };
  const previewPack = () => {
    setError(null);
    setPending(null);
    setPendingPack(null);
    Promise.resolve().then(() => pickSkills()).then((pack) => {
      if (!pack) return;
      if (pack.skills.length === 1) setPending(pack.skills[0]);
      else setPendingPack(pack.skills);
    }).catch((e) => setError(String(e?.message || e)));
  };
  const closePreview = () => { setPending(null); setPendingPack(null); setPasted(''); setUrl(''); setAdding(false); };
  const confirmRemove = (name: string) => Alert.alert('Archive this skill?', `/${name} moves to Archive. Nothing is deleted; you can restore it later.`, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Archive', onPress: () => remove(name) },
  ]);
  const resetFilters = () => { setQuery(''); setFilter('all'); };

  const offeredLibrary = skillsForThisBuild(SKILL_LIBRARY).filter((item) => !skills.some((s) => s.name === item.name));
  const filtering = skillFilterActive(query, filter);
  const categoryCandidates: SkillScreenEntry[] = [
    ...skills.filter((s) => !isBundledPackSkill(s)).map((skill) => ({ skill, installed: skill })),
    ...offeredLibrary.map((skill) => ({ skill })),
  ];
  const categoryMatches = categoryCandidates.filter((entry) => entryMatches(entry, query, filter));
  const setupVisible = filterSetupNeeded(collectSetupNeeded(skills, offeredLibrary), query, filter);
  const noBuiltInMatches = filtering && !categoryMatches.length && !setupVisible.length;
  const emptyBecauseNoPacks = !packSearchActive || packMatchCount === 0;
  const packInstalled = filtering ? skills.filter((skill) => entryMatches({ skill, installed: skill }, query, filter)) : skills;
  const summary = filtering
    ? `${categoryMatches.length} of ${categoryCandidates.length} installed and built-in skills match.`
    : `${skills.length} installed, ${offeredLibrary.length} offered in the built-in library.`;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Skills" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={[styles.meta, { color: colors.textSecondary }]}>Skills change how the model thinks and writes. They do not add new abilities. Tools do the outside work, such as web search or a calculator.</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>Open a group and tap Add. Switch a skill on or off here, or call it with /name in a chat.</Text>
        <SkillsFilterBar colors={colors} query={query} filter={filter} summary={summary}
          onQuery={setQuery} onFilter={setFilter} onClearQuery={() => setQuery('')} onReset={resetFilters} />
        {!skills.length && !filtering ? <EmptyState icon="zap" title="No skills added yet" body="Open a group below and add the guidance you want. Built-in skills are plain text and need no key." testID="skills-empty" /> : null}
        {noBuiltInMatches && emptyBecauseNoPacks ? (
          <EmptyState icon="search" title="No matching skills" body="No installed, built-in or bundled pack skill matches this search and filter." testID="skills-filter-empty" action={{ label: 'Clear search and filters', onPress: resetFilters }} />
        ) : null}
        {pending ? <PendingPreview pending={pending} colors={colors} onAdd={() => { add(pending); closePreview(); }} onCancel={() => setPending(null)} /> : null}
        {pendingPack ? <PackPreview pack={pendingPack} colors={colors} onAdd={(chosen) => { addMany(chosen); closePreview(); }} onCancel={() => setPendingPack(null)} /> : null}
        {error ? <Text style={[styles.warn, { color: colors.error }]} testID="skill-error">{error}</Text> : null}
        <SkillsSetupSection entries={setupVisible} colors={colors} onAdd={add} onRemove={confirmRemove} SkillRowComponent={SkillRow}
          forceOpen={filter === 'needs-setup'} />
        {[...SKILL_CATEGORIES, OWN_CATEGORY].map((category) => {
          const mine = skills.filter((s) => {
            if (categoryOf(s.name).id !== category.id) return false;
            // Bundled pack skills have their own installed list, so they are not listed as "My own skills".
            return category.id !== OWN_CATEGORY.id || !isBundledPackSkill(s);
          });
          if (category.id === OWN_CATEGORY.id && !mine.length) return null;
          return <CategoryCard key={category.id} category={category} installed={mine} allInstalled={skills} colors={colors}
            onAdd={add} onRemove={confirmRemove} query={query} filter={filter} />;
        })}
        <InstalledPackCard skills={packInstalled} colors={colors} onAdd={add} onRemove={confirmRemove} SkillRowComponent={SkillRow} forceOpen={filtering && filter !== 'needs-setup'} />
        <BundledPacksSection skills={skills} colors={colors} retentionLimit={retention?.maxActive ?? 600}
          onAdd={add} onAddMany={addMany} onRemove={confirmRemove} SkillRowComponent={SkillRow}
          externalQuery={query} globalFilter={filter} forceOpen={query.trim() !== ''} onPackMatches={onPackMatches} />
        <SkillsArchiveSection colors={colors} />
        <AddOwnCard
          colors={colors} adding={adding} pasted={pasted} url={url}
          onToggle={() => setAdding((v) => !v)} onPaste={setPasted} onUrl={setUrl}
          onPick={() => preview(pickSkill)} onPickPack={previewPack}
          onPreview={() => preview(() => parseSkill(pasted))} onPreviewUrl={() => preview(() => skillFromUrl(url))}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  meta: { ...TYPOGRAPHY.bodySmall },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  tapRow: { minHeight: 48, justifyContent: 'center' },
  warn: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  input: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, minHeight: 120, textAlignVertical: 'top', fontSize: FONT_SIZE.compact },
  urlInput: { minHeight: 48, textAlignVertical: 'center' },
  form: { gap: SPACING.md },
});
