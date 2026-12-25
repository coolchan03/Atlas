/**
 * Code tools in one screen: the code editor, the code sandbox, the coding rules and the GitHub how-to steps. Each tab is
 * the existing tool, so nothing is copied.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { HubScreen } from './HubScreen';
import { EditorPane } from './EditorPane';
import { CodeSandboxScreen } from '../screens/CodeSandboxScreen';
import { CodingRulesScreen } from '../coding/CodingRulesScreen';
import { HowToSection } from '../howto/HowToSection';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

const HowToTab: React.FC = () => {
  const { colors } = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.howto} testID="code-workspace-howto">
      <Text style={[styles.intro, { color: colors.textSecondary }]}>Steps and commands to push and pull code, update a repo, build the apps and publish a site. For your repos and token, open GitHub.</Text>
      <HowToSection />
    </ScrollView>
  );
};

export const CodeWorkspaceScreen: React.FC = () => (
  <HubScreen title="Code workspace" testID="code-workspace" tabs={[
    { id: 'editor', label: 'Code editor', icon: 'code', render: () => <EditorPane kind="code" /> },
    { id: 'sandbox', label: 'Sandbox', icon: 'terminal', render: () => <CodeSandboxScreen embedded /> },
    { id: 'rules', label: 'Coding rules', icon: 'list', render: () => <CodingRulesScreen embedded /> },
    { id: 'github', label: 'How to GitHub', icon: 'github', render: () => <HowToTab /> },
  ]} />
);

const styles = StyleSheet.create({
  howto: { padding: SPACING.lg, gap: SPACING.md },
  intro: { ...TYPOGRAPHY.bodySmall },
});
