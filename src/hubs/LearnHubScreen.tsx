/**
 * Learn hub (S2-05): study planner, exam prep, tutors and languages/travel in one screen. The planner and exam prep
 * tabs embed the existing screens; the tutor and language tabs list the existing study, tutor, travel and language
 * screens, so exam progress, study plans, questions and phrase lists stay in their original stores.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { DestinationList, type Destination } from '../shell/DestinationList';
import { go } from '../shell/destinations';
import { shownOnly } from '../platform/featureSupport';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { PlannerScreen } from '../screens/PlannerScreen';
import { CpaPrepScreen } from '../cpa/CpaScreens';
import { LEARN_LANGUAGE_LINKS, LEARN_TUTOR_LINKS, type LearnDestination } from './learnDestinations';
import { VisualNovelScreen } from '../visualNovel';
import { ExamMaterialsScreen } from '../learning/examMaterials';

function toDestinations(links: LearnDestination[]): Destination[] {
  return shownOnly(links, (link) => link.screen).map((link) => ({
    id: link.id, title: link.title, description: link.description, icon: link.icon,
    onPress: () => go(link.screen, link.params),
  }));
}

const LinkList: React.FC<{ heading: string; links: LearnDestination[]; testID: string }> = ({ heading, links, testID }) => {
  const { colors } = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.content} testID={testID} keyboardShouldPersistTaps="handled">
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        These open the existing learning screens. Courses, exam topics, practice progress, plans and saved phrases stay
        where they were; nothing is copied into this hub.
      </Text>
      <DestinationList heading={heading} items={toDestinations(links)} />
    </ScrollView>
  );
};

/** Tabs of the Learn hub. Exported so tests and the hub agree on the tab order. */
export const learnTabs = (): HubTab[] => [
  { id: 'planner', label: 'Study planner', icon: 'calendar', render: () => <PlannerScreen embedded /> },
  { id: 'exams', label: 'Exam prep', icon: 'award', render: () => <CpaPrepScreen embedded /> },
  { id: 'story', label: 'Story lessons', icon: 'book-open', render: () => <VisualNovelScreen embedded /> },
  { id: 'materials', label: 'Exam materials', icon: 'file-text', render: () => <ExamMaterialsScreen embedded /> },
  { id: 'tutor', label: 'Tutor & practice', icon: 'users', render: () => <LinkList heading="Tutor and study" links={LEARN_TUTOR_LINKS} testID="learn-tutor" /> },
  { id: 'languages', label: 'Languages & Travel', icon: 'globe', render: () => <LinkList heading="Languages and travel" links={LEARN_LANGUAGE_LINKS} testID="learn-languages" /> },
];

export const LearnHubScreen: React.FC = () => (
  <HubScreen title="Learn" testID="learn-hub" tabs={learnTabs()} />
);

const styles = StyleSheet.create({
  content: { width: '100%' as const, maxWidth: 1100, alignSelf: 'center' as const, padding: SPACING.lg, paddingBottom: SPACING.xxl },
  intro: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.md },
});
