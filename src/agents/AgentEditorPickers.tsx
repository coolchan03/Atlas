import React, { useMemo, useState } from 'react';
import { Linking, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { toolOfferedHere } from '../services/tools/shellTool';
import { isToolKeyReady, toolKeyRequirement, useToolKeyState } from '../services/tools/toolCredentials';
import { useSkills } from '../skills/skillsStore';
import { BUNDLED_PACKS, findCuratedSkill } from '../skills/catalog';
import { buildSkillPicker, buildToolPicker, editorSkills, type SkillPickerItem, type ToolPickerItem } from './agentEditorData';

interface ToolsProps { tools: string[]; onChange: (tools: string[]) => void }

type PickerStyles = ReturnType<typeof createStyles>;

function packSourceLabel(packTitle: string, source?: string): string {
  const suffix = source ? ` (${source})` : '';
  return `Bundled pack: ${packTitle}${suffix}`;
}

/** One plain link that opens the real page where the person gets a missing key. */
function KeyLink({ url, label, colors, styles, testID }: { url: string; label: string; colors: ThemeColors; styles: PickerStyles; testID: string }) {
  return (
    <TouchableOpacity
      onPress={() => { void Linking.openURL(url).catch(() => undefined); }}
      style={styles.keyLink}
      accessibilityRole="link"
      accessibilityLabel={label}
      testID={testID}
    >
      <Icon name="external-link" size={14} color={colors.primary} />
      <Text style={styles.keyLinkText}>{label}</Text>
    </TouchableOpacity>
  );
}

function ToolRow({ tool, label, on, blocked, onToggle }: {
  tool: ToolPickerItem;
  label?: string;
  on: boolean;
  blocked?: boolean;
  onToggle?: (value: boolean) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const requirement = toolKeyRequirement(tool.id);
  const locked = !!blocked && !!requirement;
  const checked = locked ? false : on;
  return (
    <View style={styles.row} testID={`agent-tool-row-${tool.id}`}>
      <View style={styles.rowText}>
        <View style={styles.nameRow}>
          <Text style={styles.rowTitle}>{tool.name}</Text>
          {locked && <Icon name="lock" size={13} color={colors.textMuted} style={styles.lockIcon} />}
        </View>
        <Text style={styles.rowMeta}>{label ? `${tool.scope} | ${label}` : tool.scope}</Text>
        {locked && requirement && (
          <View style={styles.keyBox}>
            <Text style={styles.keyNeeded} testID={`agent-tool-key-needed-${tool.id}`}>
              {`Needs ${requirement.label}. ${requirement.setupHint}`}
            </Text>
            <KeyLink url={requirement.getKeyUrl} label={requirement.getKeyLabel} colors={colors} styles={styles} testID={`agent-tool-key-link-${tool.id}`} />
          </View>
        )}
      </View>
      {onToggle ? (
        <Switch
          value={checked}
          disabled={locked}
          onValueChange={(value) => { if (!locked) onToggle(value); }}
          trackColor={{ false: colors.border, true: `${colors.primary}80` }}
          thumbColor={checked ? colors.primary : colors.textMuted}
          testID={`agent-tool-switch-${tool.id}`}
          accessibilityLabel={`${checked ? 'Remove' : 'Add'} ${tool.name}`}
          accessibilityState={{ disabled: locked, checked }}
        />
      ) : null}
    </View>
  );
}

/** Searchable tool picker built from the real registry, with platform limits, permission scopes and key gates (audit AG09). */
export function AgentToolsSection({ tools, onChange }: ToolsProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const keyState = useToolKeyState();
  const [search, setSearch] = useState('');
  const view = useMemo(() => buildToolPicker(AVAILABLE_TOOLS, search, toolOfferedHere), [search]);
  const toggle = (id: string, on: boolean) => {
    if (on) {
      if (!isToolKeyReady(id, keyState)) return;
      if (!tools.includes(id)) onChange([...tools, id]);
      return;
    }
    onChange(tools.filter((x) => x !== id));
  };
  const toggleGroup = (ids: string[], on: boolean) => {
    if (on) {
      const add = ids.filter((id) => isToolKeyReady(id, keyState) && !tools.includes(id));
      if (add.length) onChange([...tools, ...add]);
      return;
    }
    onChange(tools.filter((x) => !ids.includes(x)));
  };
  return (
    <View>
      <Text style={styles.label}>Tools this agent may use</Text>
      <Text style={styles.hint}>Tools add outside abilities, such as web search, a calculator or files. Tools that need an API key stay off until the key is saved. The line under each name says what it may do and whether it asks you first.</Text>
      <TextInput
        style={styles.input}
        value={search}
        onChangeText={setSearch}
        placeholder="Search tools by name, group or permission"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        testID="agent-tool-search"
      />
      {view.available.map((group) => {
        const readyIds = group.tools.filter((tool) => isToolKeyReady(tool.id, keyState)).map((tool) => tool.id);
        const allReadyOn = readyIds.length > 0 && readyIds.every((id) => tools.includes(id));
        return (
          <View key={group.id} style={styles.group} testID={`agent-tool-group-${group.id}`}>
            <View style={styles.groupRow}>
              <Text style={styles.groupTitle}>{group.label}</Text>
              {readyIds.length > 0 && (
                <Switch
                  value={allReadyOn}
                  onValueChange={(next) => toggleGroup(readyIds, next)}
                  trackColor={{ false: colors.border, true: `${colors.primary}80` }}
                  thumbColor={allReadyOn ? colors.primary : colors.textMuted}
                  testID={`agent-tool-group-switch-${group.id}`}
                  accessibilityLabel={`${allReadyOn ? 'Remove' : 'Add'} all ready tools in ${group.label}`}
                  accessibilityState={{ checked: allReadyOn }}
                />
              )}
            </View>
            {group.tools.map((tool) => {
              const blocked = !isToolKeyReady(tool.id, keyState);
              const on = tools.includes(tool.id);
              return <ToolRow key={tool.id} tool={tool} label={tool.id} on={on} blocked={blocked} onToggle={(value) => toggle(tool.id, value)} />;
            })}
          </View>
        );
      })}
      {view.available.length === 0 && <Text style={styles.hint}>No tool offered on this build matches your search.</Text>}
      {view.unavailable.length > 0 && (
        <View style={styles.group}>
          <Text style={styles.groupTitle}>Not available on this build</Text>
          {view.unavailable.slice(0, 12).map((tool) => <ToolRow key={tool.id} tool={tool} label={tool.reason} on={false} />)}
        </View>
      )}
    </View>
  );
}

interface SkillsProps { skills: string[]; onChange: (skills: string[]) => void; visible?: boolean }

function SkillRow({ item, onToggle }: { item: SkillPickerItem; onToggle: (value: boolean) => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const checked = item.blocked ? false : item.assigned;
  return (
    <View style={styles.row} testID={`agent-skill-row-${item.name}`}>
      <View style={styles.rowText}>
        <View style={styles.nameRow}>
          <Text style={styles.rowTitle}>{item.name}</Text>
          {item.blocked && <Icon name="lock" size={13} color={colors.textMuted} style={styles.lockIcon} />}
        </View>
        <Text style={styles.rowMeta} numberOfLines={2}>{item.description}</Text>
        <Text style={styles.rowMeta}>{`${item.version} | ${item.statusLabel}`}</Text>
        {item.packTitle && (
          <Text style={styles.rowMeta} numberOfLines={2} testID={`agent-skill-pack-${item.name}`}>
            {packSourceLabel(item.packTitle, item.source)}
          </Text>
        )}
        <Text style={styles.rowMeta}>{`Test state: ${item.testState}`}</Text>
        {item.blocked && (
          <View style={styles.keyBox}>
            <Text style={styles.keyNeeded} testID={`agent-skill-blocked-${item.name}`}>{item.blockReason || 'This skill cannot be assigned until its setup exists.'}</Text>
            {item.keyUrl && (
              <KeyLink
                url={item.keyUrl}
                label={`Get ${item.keyName ?? 'API key'}`}
                colors={colors}
                styles={styles}
                testID={`agent-skill-key-link-${item.name}`}
              />
            )}
          </View>
        )}
      </View>
      <Switch
        value={checked}
        disabled={item.blocked}
        onValueChange={(value) => { if (!item.blocked) onToggle(value); }}
        trackColor={{ false: colors.border, true: `${colors.primary}80` }}
        thumbColor={checked ? colors.primary : colors.textMuted}
        testID={`agent-skill-switch-${item.name}`}
        accessibilityLabel={`${checked ? 'Unassign' : 'Assign'} skill ${item.name}`}
        accessibilityState={{ disabled: item.blocked, checked }}
      />
    </View>
  );
}

/** Searchable skill picker for an agent: skills guide how the model thinks and writes (audit AG10). */
export function AgentSkillsSection({ skills, onChange, visible = true }: SkillsProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const installed = useSkills((state) => state.skills);
  const [search, setSearch] = useState('');
  // Keep the first render light: load the curated library at once. Load the 20 MB pack data only when
  // searching, or when this agent already has a bundled pack skill that is not installed.
  const needsPacks = search.trim().length > 0 || skills.some((name) => !installed.some((s) => s.name === name) && !findCuratedSkill(name));
  const all = useMemo(() => editorSkills(installed, { includePacks: needsPacks }), [installed, needsPacks]);
  const items = useMemo(() => buildSkillPicker({ installed: all.installed, library: all.library, assigned: skills, query: search }), [all, skills, search]);
  if (!visible) return null;
  const shown = items.slice(0, 40);
  const toggle = (name: string, on: boolean) => {
    const item = items.find((entry) => entry.name === name);
    if (on && item?.blocked) return;
    onChange(on ? [...skills, name] : skills.filter((x) => x !== name));
  };
  return (
    <View>
      <Text style={styles.label}>Skills</Text>
      <Text style={styles.hint}>Skills change how the model thinks and writes. They do not add new abilities; tools add outside abilities. Assigned skills apply when matching; blocked skills stay off until their missing setup exists. {`${skills.length} assigned.`} Type in the search box to search all {BUNDLED_PACKS.length} bundled skill packs.</Text>
      <TextInput
        style={styles.input}
        value={search}
        onChangeText={setSearch}
        placeholder="Search skills by name or what they do"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        testID="agent-skill-search"
      />
      {shown.map((item) => <SkillRow key={item.name} item={item} onToggle={(value) => toggle(item.name, value)} />)}
      {items.length === 0 && <Text style={styles.hint}>No skill matches your search.</Text>}
      {items.length > shown.length && <Text style={styles.hint}>{`Showing ${shown.length} of ${items.length}. Type in the search box to narrow the list.`}</Text>}
    </View>
  );
}

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  label: { ...TYPOGRAPHY.label, color: colors.text, marginBottom: SPACING.sm, marginTop: SPACING.lg, textTransform: 'uppercase' as const, fontWeight: '400' as const },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginBottom: SPACING.sm },
  input: { ...TYPOGRAPHY.body, backgroundColor: colors.surface, borderRadius: 8, padding: SPACING.md, color: colors.text, marginBottom: SPACING.sm, minHeight: SIZES.touchTarget },
  group: { marginTop: SPACING.sm },
  groupRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, minHeight: SIZES.touchTarget },
  groupTitle: { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.sm, marginBottom: SPACING.xs, fontWeight: '400' as const, flex: 1 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget },
  rowText: { flex: 1, paddingRight: SPACING.md },
  nameRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  rowTitle: { ...TYPOGRAPHY.body, color: colors.text, fontWeight: '400' as const },
  rowMeta: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
  lockIcon: { marginLeft: 2 },
  keyBox: { marginTop: SPACING.xs, gap: SPACING.xs, paddingTop: SPACING.xs, borderTopWidth: 1, borderTopColor: colors.border },
  keyNeeded: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  keyLink: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget },
  keyLinkText: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
});
