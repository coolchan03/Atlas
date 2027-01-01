import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { changeProjectRepo, createRepoInFolder } from '../services/github/githubProjects';
import { GitHubError } from '../services/github/githubApi';
import type { Project } from '../types';

const errorText = (e: unknown): string => (e instanceof GitHubError || e instanceof Error ? e.message : 'Something went wrong.');

/**
 * On the GitHub folder: start a new repo. On a repo's project: point it at another repo. The work is done by
 * services/github/githubProjects; this only collects the text and shows what came back.
 */
export const GitHubRepoSection: React.FC<{ project: Project }> = ({ project }) => {
  const { colors } = useTheme();
  const [value, setValue] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isFolder = !!project.githubFolder;
  if (!isFolder && !project.githubRepo) return null;

  const submit = async () => {
    setBusy(true);
    setNote(null);
    try {
      const problem = isFolder ? await createRepoInFolder(value) : changeProjectRepo(project.id, value);
      if (problem) setNote(problem);
      else { setValue(''); setNote(isFolder ? 'Repo created. It is in this folder now.' : `Now pointing at ${value.trim()}.`); }
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID="github-section">
      {isFolder ? null : <Text style={[styles.label, { color: colors.text }]} testID="github-repo-label">{`Repository: ${project.githubRepo}`}</Text>}
      <TextInput
        style={[styles.input, { borderColor: colors.border, color: colors.text }]}
        value={value}
        onChangeText={setValue}
        placeholder={isFolder ? 'New repo name, for example my-notes' : 'owner/name of the repo to use'}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={isFolder ? 'New repository name' : 'Repository owner and name'}
        testID="github-input"
      />
      <Button title={isFolder ? 'New repo' : 'Change repo'} onPress={submit} variant="outline" size="small" disabled={busy || !value.trim()} testID="github-submit" />
      {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="github-note">{note}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 8, padding: SPACING.lg, marginHorizontal: SPACING.lg, marginVertical: SPACING.md, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.bodySmall },
  note: { ...TYPOGRAPHY.bodySmall },
});
