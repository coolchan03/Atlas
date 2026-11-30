import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { addExamSkills, examSkillsAdded } from '../skills/addExamSkills';
import { examSkillNames } from '../skills/examSkills';
import { useSkills } from '../skills/skillsStore';
import { examLabel, type ExamCode } from './blueprints';

/** Offered on the page of an exam the person has set up (the CPA exams and the bar exam): the tutor and practice skills made for it, added with one tap. */
export function ExamSkillsCard({ code }: { code: ExamCode }) {
  const { colors } = useTheme();
  const skills = useSkills((s) => s.skills);
  const names = examSkillNames(code);
  if (!names.length) return null;
  const { total, added } = examSkillsAdded(code, skills.map((x) => x.name));
  const all = added === total;
  return (
    <Card style={styles.card} testID="cpa-skills">
      <Text style={[styles.title, { color: colors.text }]}>Skills for the {examLabel(code)} exam</Text>
      <Text style={{ color: colors.textSecondary }}>A tutor for each topic, practice questions that explain every wrong answer, {code === 'BAR' ? 'essay and performance test coaching' : 'task-based simulations and tax research'}, and study methods. They teach and check; they are not {code === 'BAR' ? 'legal' : 'tax'} advice. You can switch any of them off under Skills.</Text>
      <Text style={{ color: colors.textMuted }} testID="cpa-skills-count">{all ? `All ${total} skills are added.` : `${added} of ${total} skills added.`}</Text>
      <Button title={all ? 'Added' : `Add ${total - added} skill${total - added === 1 ? '' : 's'}`} variant="outline" disabled={all} onPress={() => addExamSkills(code)} testID="cpa-skills-add" />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
});
