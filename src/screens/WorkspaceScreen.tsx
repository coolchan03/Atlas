import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { ProjectsScreen } from './ProjectsScreen';
import { AgentsScreen } from './AgentsScreen';
import { WorkspaceOrganizer } from '../workspace/WorkspaceOrganizer';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { useNavigation } from '@react-navigation/native';
import { usePhone, useBarItems } from '../phone/usePhone';
import { PhoneActionSheet } from '../phone/PhoneActionSheet';
import { useShellNav } from '../design/useShellNav';
import { tabTopEdges } from '../phone/tabTopEdges';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';

type WorkspaceSection = 'projects' | 'agents';

/**
 * One destination for both projects and agent personas: Projects only on a phone whose bar has Agents, tabs on other
 * phones and small windows, two panes on large tablets. The Projects list stays at one place in the tree in every
 * layout, so folding, unfolding or rotating never resets its search, scroll or open project; Agents, once opened,
 * stays mounted too and is hidden rather than removed.
 */
export const WorkspaceScreen: React.FC = () => {
  const [section, setSection] = useState<WorkspaceSection>('projects');
  const [agentsSeen, setAgentsSeen] = useState(false);
  const { colors } = useTheme();
  const shell = useShellNav();
  const [organizer, setOrganizer] = useState(false);
  const { twoPane: wide } = useLayoutClass();
  const navigation = useNavigation<any>();
  const phone = usePhone();
  const bar = useBarItems();
  const { projectsOnly, twoPane, tabs, showProjects, showAgents } = workspaceMode(phone && bar.includes('agents'), wide, section);
  useEffect(() => { if (showAgents && !agentsSeen) setAgentsSeen(true); }, [showAgents, agentsSeen]);
  const { onPhoneTabs, projectsAccessory, agentsAccessory } = workspaceAccessories({
    phone, tabs, section, setSection, colors,
    extras: projectsOnly ? (
      <PhoneActionSheet title="Projects" testID="workspace-more" actions={[
        { id: 'artifacts', label: 'Open artifacts', icon: 'layers', onPress: () => navigation.navigate('Artifacts') },
        { id: 'organize', label: 'Organize workspace files', icon: 'archive', onPress: () => setOrganizer(true) },
      ]} />
    ) : undefined,
  });
  return (
    <SafeAreaView edges={tabTopEdges(shell.kind)} style={[staticStyles.h4, { backgroundColor: colors.background }]} testID={projectsOnly ? 'workspace-phone' : undefined}>
      {tabs && !onPhoneTabs && <WorkspaceTabs section={section} onPick={setSection} />}
      <View testID={twoPane ? 'workspace-two-pane' : undefined} style={twoPane ? staticStyles.h2 : staticStyles.h8}>
        <View testID={twoPane ? 'workspace-pane-projects' : undefined} style={[staticStyles.h3, !showProjects && staticStyles.hidden]}>
          <ProjectsScreen embedded headerAccessory={projectsAccessory} />
        </View>
        {(showAgents || agentsSeen) && !projectsOnly && (
          <View testID={twoPane ? 'workspace-pane-agents' : undefined} style={[staticStyles.h3, twoPane && [staticStyles.divider, { borderLeftColor: colors.border }], !showAgents && staticStyles.hidden]}>
            <AgentsScreen embedded headerAccessory={agentsAccessory} />
          </View>
        )}
      </View>
      {organizer && <WorkspaceOrganizer onClose={() => setOrganizer(false)} />}
    </SafeAreaView>
  );
};

/** The Projects / Agents switch on a phone with tabs sits in the top header, so Projects keeps one header with Atlantis. */
function workspaceAccessories({ phone, tabs, section, setSection, colors, extras }: {
  phone: boolean; tabs: boolean; section: WorkspaceSection;
  setSection: (s: WorkspaceSection) => void; colors: any; extras?: React.ReactElement;
}) {
  const onPhoneTabs = phone && tabs;
  const switchTo = (target: WorkspaceSection, label: string, icon: string) => (
    <TouchableOpacity testID={`workspace-${target}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => setSection(target)} style={staticStyles.switch}>
      <Icon name={icon} size={18} color={colors.textSecondary} />
      <Text style={[staticStyles.switchText, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
  const switchAgents = onPhoneTabs && section === 'projects' ? switchTo('agents', 'Agents', 'users') : undefined;
  const switchProjects = onPhoneTabs && section === 'agents' ? switchTo('projects', 'Projects', 'folder') : undefined;
  if (!onPhoneTabs) return { onPhoneTabs, projectsAccessory: extras, agentsAccessory: undefined };
  return {
    onPhoneTabs,
    projectsAccessory: <>{switchAgents}{extras}</>,
    agentsAccessory: switchProjects,
  };
}

/** Which layout this window gets, and which list shows. Pure, so the layouts are tested without resizing anything. */
export function workspaceMode(projectsOnly: boolean, wide: boolean, section: WorkspaceSection) {
  const twoPane = wide && !projectsOnly;
  const tabs = !projectsOnly && !twoPane;
  return { projectsOnly, twoPane, tabs, showProjects: !tabs || section === 'projects', showAgents: twoPane || (tabs && section === 'agents') };
}

const WorkspaceTabs: React.FC<{ section: WorkspaceSection; onPick: (s: WorkspaceSection) => void }> = ({ section, onPick }) => {
  const { colors } = useTheme();
  return (
    <View style={[staticStyles.h5, { backgroundColor: colors.background }]}>
      {(['projects', 'agents'] as const).map(key => (
        <TouchableOpacity key={key} testID={`workspace-${key}`}
          accessibilityRole="tab" accessibilityLabel={key === 'projects' ? 'Projects' : 'Agents & pals'}
          accessibilityState={{ selected: section === key }}
          onPress={() => onPick(key)}
          style={[staticStyles.h6, { backgroundColor: section === key ? colors.primary : colors.surface, borderColor: section === key ? colors.primary : colors.border }]}>
          <Text style={[staticStyles.h7, { color: section === key ? colors.background : colors.text }]}>
            {key === 'projects' ? 'Projects' : 'Agents & pals'}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};


const staticStyles = StyleSheet.create({
  h2: { flex: 1, flexDirection: 'row' },
  h3: { flex: 1 },
  h4: { flex: 1 },
  h5: { flexDirection: 'row', paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, paddingBottom: SPACING.xs, gap: SPACING.sm },
  h6: { width: 180, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', paddingVertical: SPACING.md, borderRadius: 10, borderWidth: 1 },
  h7: { ...TYPOGRAPHY.body },
  h8: { flex: 1 },
  hidden: { display: 'none' },
  divider: { borderLeftWidth: 1 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget },
  switchText: { ...TYPOGRAPHY.body },
});
