import React, { useMemo, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { toolOfferedHere } from '../services/tools/shellTool';
import { useSkills } from '../skills/skillsStore';
import { buildSkillPicker, buildToolPicker, editorSkills, type SkillPickerItem, type ToolPickerItem } from './agentEditorData';

interface ToolsProps { tools: string[]; onChange: (tools: string[]) => void }

function ToolRow({ tool, label, on, onToggle }: { tool: ToolPickerItem; label?: string; on: boolean; onToggle?: (value: boolean) => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{tool.name}</Text>
        <Text style={styles.rowMeta}>{label ? `${tool.scope} | ${label}` : tool.scope}</Text>
      </View>
      {onToggle ? <Switch value={on} onValueChange={onToggle} accessibilityLabel={`${on ? 'Remove' : 'Add'} ${tool.name}`} /> : null}
    </View>
  );
}

/** Searchable tool picker built from the real registry, with platform limits and permission scopes (audit AG09). */
export function AgentToolsSection({ tools, onChange }: ToolsProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [search, setSearch] = useState('');
  const view = useMemo(() => buildToolPicker(AVAILABLE_TOOLS, search, toolOfferedHere), [search]);
  const toggle = (id: string, on: boolean) => onChange(on ? [...tools, id] : tools.filter((x) => x !== id));
  return (
    <View>
      <Text style={styles.label}>Tools this agent may use</Text>
      <Text style={styles.hint}>Every tool in the app that works on this build. The line under each name says what it may do and whether it asks you first. Tools that do not work on this build are listed with the reason.</Text>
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
      {view.available.map((group) => (
        <View key={group.id} style={styles.group}>
          <Text style={styles.groupTitle}>{group.label}</Text>
          {group.tools.map((tool) => {
            const on = tools.includes(tool.id);
            return <ToolRow key={tool.id} tool={tool} label={tool.id} on={on} onToggle={(value) => toggle(tool.id, value)} />;
          })}
        </View>
      ))}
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
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{item.name}</Text>
        <Text style={styles.rowMeta} numberOfLines={2}>{item.description}</Text>
        <Text style={styles.rowMeta}>{`${item.version} | ${item.statusLabel}`}</Text>
        <Text style={styles.rowMeta}>{`Test state: ${item.testState}`}</Text>
      </View>
      <Switch value={item.assigned} onValueChange={onToggle} accessibilityLabel={`${item.assigned ? 'Unassign' : 'Assign'} skill ${item.name}`} />
    </View>
  );
}

/** Searchable skill picker for an agent: prerequisites, version, test state and assignment (audit AG10). */
export function AgentSkillsSection({ skills, onChange, visible = true }: SkillsProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const installed = useSkills((state) => state.skills);
  const [search, setSearch] = useState('');
  const all = useMemo(() => editorSkills(installed), [installed]);
  const items = useMemo(() => buildSkillPicker({ installed: all.installed, library: all.library, assigned: skills, query: search }), [all, skills, search]);
  if (!visible) return null;
  const shown = items.slice(0, 40);
  const toggle = (name: string, on: boolean) => onChange(on ? [...skills, name] : skills.filter((x) => x !== name));
  return (
    <View>
      <Text style={styles.label}>Skills</Text>
      <Text style={styles.hint}>Skills this agent uses for matching tasks, even if they are not switched on under Skills. A skill is instructions only unless the app can run what it needs. {`${skills.length} assigned.`}</Text>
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
  label: { ...TYPOGRAPHY.label, color: colors.text, marginBottom: SPACING.sm, marginTop: SPACING.lg, textTransform: 'uppercase' as const },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginBottom: SPACING.sm },
  input: { ...TYPOGRAPHY.body, backgroundColor: colors.surface, borderRadius: 8, padding: SPACING.md, color: colors.text, marginBottom: SPACING.sm },
  group: { marginTop: SPACING.sm },
  groupTitle: { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.sm, marginBottom: SPACING.xs },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, paddingVertical: 6 },
  rowText: { flex: 1, paddingRight: SPACING.md },
  rowTitle: { ...TYPOGRAPHY.body, color: colors.text },
  rowMeta: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
});
