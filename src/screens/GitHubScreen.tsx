import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavigationRouteContext } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useWideLayout } from '../hooks/useWideLayout';
import { useGitHubRepos } from '../services/github/githubRepos';
import { loadGitHubToken, saveGitHubToken } from '../services/github/githubToken';
import { GITHUB_TOKEN_URL } from '../services/tools/toolCredentials';
import { getUser, GitHubError } from '../services/github/githubApi';
import { useLiveAlerts, checkLiveAlertsOnce } from '../digest/liveAlerts';
import { EmptyState } from '../components/EmptyState';
import { Fold } from '../components/Fold';
import { HowToSection } from '../howto/HowToSection';
import { ExternalLinkFeedback, useExternalLink } from '../components/ExternalLinkFeedback';
import { ICON_BUTTON } from '../constants/touch';

const RULES = 'Atlantis uses only the repos listed here. It changes files only on branches it makes, named atlas/, and never on the default branch. It merges only pull requests it opened. Every change asks you first.';

/** The listed repos grouped by owner, so each owner reads as a folder with its repos inside. Pure. */
export function reposByOwner(repos: string[]): Array<{ owner: string; repos: string[] }> {
  const groups = new Map<string, string[]>();
  for (const full of repos) {
    const owner = full.split('/')[0] ?? full;
    groups.set(owner, [...(groups.get(owner) ?? []), full]);
  }
  return [...groups.entries()].map(([owner, list]) => ({ owner, repos: list }));
}

const errorText = (e: unknown): string => (e instanceof GitHubError || e instanceof Error ? e.message : 'Something went wrong.');

export const GitHubScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(1000);
  // Opened from search for the how-to steps: show them open.
  const openHowTo = !!(React.useContext(NavigationRouteContext)?.params as { howTo?: boolean } | undefined)?.howTo;
  const repos = useGitHubRepos((st) => st.repos);
  const addRepo = useGitHubRepos((st) => st.add);
  const removeRepo = useGitHubRepos((st) => st.remove);
  const [connected, setConnected] = useState(false);
  const [login, setLogin] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [repoInput, setRepoInput] = useState('');
  const [note, setNote] = useState('');
  const tokenLink = useExternalLink();
  const liveOn = useLiveAlerts((st) => st.enabled);

  useEffect(() => {
    let alive = true;
    loadGitHubToken()
      .then((t) => { if (alive) setConnected(!!t); })
      .catch((e) => { if (alive) setNote(errorText(e)); });
    return () => { alive = false; };
  }, []);

  const saveToken = async () => {
    if (!tokenInput.trim()) { setNote('Paste a token first. To remove the saved one, use Remove token.'); return; }
    try {
      await saveGitHubToken(tokenInput);
      setConnected(!!tokenInput.trim());
      setTokenInput('');
      setLogin('');
      setNote('Token saved on this phone.');
    } catch (e) {
      setNote(errorText(e));
    }
  };

  const testConnection = async () => {
    try {
      const token = await loadGitHubToken();
      if (!token) { setNote('Add a token first.'); return; }
      setNote('Checking the connection…');
      const user = await getUser(token);
      setLogin(user.login);
      setNote(`Connected as ${user.login}.`);
    } catch (e) {
      setNote(errorText(e));
    }
  };

  const removeToken = async () => {
    try {
      await saveGitHubToken('');
      setConnected(false);
      setLogin('');
      setTokenInput('');
      setNote('Token removed.');
    } catch (e) {
      setNote(errorText(e));
    }
  };

  const addRepoPressed = () => {
    const problem = addRepo(repoInput);
    setNote(problem ?? `Added ${repoInput.trim()}.`);
    if (!problem) setRepoInput('');
  };

  const field = [styles.field, { borderColor: colors.border, color: colors.text }];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="github-screen">
      <ScreenHeader title="GitHub" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, wide.column]}>
        <Text style={[styles.description, { color: colors.textSecondary }]}>{RULES}</Text>

        <Text style={[styles.section, { color: colors.text }]}>Token</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="github-status">
          {connected ? (login ? `Connected as ${login}.` : 'A token is saved on this phone.') : 'No token yet. Create a fine-grained token on GitHub with access to the repos you list, then paste it here.'}
        </Text>
        <TouchableOpacity
          onPress={() => { void tokenLink.open(GITHUB_TOKEN_URL); }}
          style={styles.linkRow}
          accessibilityRole="link"
          accessibilityLabel="Create a GitHub token"
          testID="github-get-token"
        >
          <Icon name="external-link" size={16} color={colors.primary} />
          <Text style={[styles.action, { color: colors.primary }]}>Create a GitHub token</Text>
        </TouchableOpacity>
        <ExternalLinkFeedback link={tokenLink} url={GITHUB_TOKEN_URL} testID="github-get-token" />
        <TextInput
          value={tokenInput}
          onChangeText={setTokenInput}
          placeholder="Paste a token"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="GitHub token"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          style={field}
          testID="github-token-input"
        />
        <View style={styles.actions}>
          <TouchableOpacity onPress={saveToken} accessibilityRole="button" style={styles.actionButton} testID="github-token-save" accessibilityLabel={"Save token"} >
            <Text style={[styles.action, { color: colors.primary }]}>Save token</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={testConnection} accessibilityRole="button" style={styles.actionButton} testID="github-test" accessibilityLabel={"Test connection"} >
            <Text style={[styles.action, { color: colors.primary }]}>Test connection</Text>
          </TouchableOpacity>
          {connected ? (
            <TouchableOpacity onPress={removeToken} accessibilityRole="button" style={styles.actionButton} testID="github-token-remove" accessibilityLabel={"Remove token"} >
              <Text style={[styles.action, { color: colors.primary }]}>Remove token</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={[styles.section, { color: colors.text }]}>Repos Atlantis may use</Text>
        <View style={styles.addRow}>
          <TextInput
            value={repoInput}
            onChangeText={setRepoInput}
            accessibilityLabel="Repository owner and name"
            placeholder="owner/name"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[...field, styles.addField]}
            testID="github-repo-input"
          />
          <TouchableOpacity onPress={addRepoPressed} accessibilityRole="button" accessibilityLabel="Add repo" testID="github-repo-add" style={styles.addButton}>
            <Icon name="plus" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
        {repos.length === 0 ? (
          <EmptyState icon="github" title="No repos yet" body={connected ? 'Type a repo as owner/name in the box above and tap Add.' : 'Paste a token above and tap Test connection. Then add a repo.'} />
        ) : reposByOwner(repos).map(({ owner, repos: list }) => (
          <View key={owner} testID={`github-owner-${owner}`} style={styles.owner}>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{`${owner}/`}</Text>
            {list.map((full) => (
              <View key={full} style={[styles.repoRow, { borderColor: colors.border }]} testID={`github-repo-${full}`}>
                <Text style={[styles.repoName, { color: colors.text }]}>{full.slice(owner.length + 1)}</Text>
                <TouchableOpacity style={ICON_BUTTON} onPress={() => removeRepo(full)} accessibilityRole="button" accessibilityLabel={`Remove ${full}`} testID={`github-repo-remove-${full}`}>
                  <Icon name="x" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ))}

        <Text style={[styles.section, { color: colors.text }]}>Live alerts</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>While Atlantis is open, it checks the repos every five minutes and tells you about a new pull request or a failed check.</Text>
        <TouchableOpacity onPress={() => useLiveAlerts.getState().setEnabled(!liveOn)} style={styles.actionButton} testID="github-live-toggle" accessibilityRole="switch" accessibilityState={{ checked: liveOn }} accessibilityLabel={liveOn ? 'Turn off live alerts' : 'Turn on live alerts'} >
          <Text style={[styles.action, { color: colors.primary }]}>{liveOn ? 'Turn off live alerts' : 'Turn on live alerts'}</Text>
        </TouchableOpacity>
        {liveOn ? <TouchableOpacity onPress={() => { void checkLiveAlertsOnce().catch((e) => setNote(errorText(e))); }} style={styles.actionButton} testID="github-live-check" accessibilityRole="button" accessibilityLabel="Check live alerts now">
          <Text style={[styles.action, { color: colors.primary }]}>Check now</Text>
        </TouchableOpacity> : null}
        {note ? <Text style={[styles.meta, { color: colors.text }]} testID="github-note">{note}</Text> : null}

        <Fold title="How-to: push code, build the apps, publish a site" testID="github-howto" defaultOpen={openHowTo}>
          <HowToSection />
        </Fold>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.sm },
  description: { ...TYPOGRAPHY.bodySmall },
  section: { ...TYPOGRAPHY.h3, marginTop: SPACING.md },
  meta: { ...TYPOGRAPHY.meta },
  field: { borderWidth: 1, minHeight: 48, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  action: { ...TYPOGRAPHY.bodySmall },
  actionButton: { minHeight: 48, justifyContent: 'center' },
  linkRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: SPACING.xs, minHeight: 48 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  addField: { flex: 1 },
  addButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  owner: { gap: SPACING.xs },
  repoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, padding: SPACING.md },
  repoName: { ...TYPOGRAPHY.body },
});
