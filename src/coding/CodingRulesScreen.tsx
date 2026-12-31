import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useWideLayout } from '../hooks/useWideLayout';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import * as DT from '../atlasTools/deviceTools';
import { CODING_RULES_FILE, loadCodingRules, saveCodingRules } from './codingRules';
import { loadCodingMemory } from './codingMemory';
import { DependencyApprovalCard } from './DependencyApprovalCard';
import { CodingBudgetCard } from './CodingBudgetCard';
import { WorkFolderSection } from './WorkFolderSection';
import { ShellModeSection } from './ShellModeSection';
import { logIgnored } from '../utils/logIgnored';
import { ScreenControlSection } from '../windowsHost/ScreenControlSection';
import { MailAccountSection } from '../windowsHost/MailAccountSection';
import { VercelTokenSection } from '../devlinks/VercelTokenSection';

/** Reads a project file from the workspace. A missing file gives null. */
const readText = (path: string): Promise<string | null> => DT.readFile(path).then((t) => (t.startsWith('File not found') ? null : t));
const writeText = (path: string, content: string): Promise<void> => DT.writeFile(path, content, false).then(() => undefined);

interface Props {
  /** The project whose memory notes are shown. Empty for the default project. */
  projectId?: string;
  /** Shown inside a tab of another screen: no top inset and no header of its own. */
  embedded?: boolean;
}

/** Edits the project's CODING_RULES.md, shows its memory notes, and lists drafts waiting for approval. */
export const CodingRulesScreen: React.FC<Props> = ({ projectId = '', embedded = false }) => {
  const styles = useThemedStyles(createStyles);
  const [rules, setRules] = useState('');
  const [memory, setMemory] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([loadCodingRules(readText), loadCodingMemory(projectId, readText)])
      .then(([text, notes]) => {
        if (!live) return;
        setRules(text);
        setMemory(notes ? notes.split('\n') : []);
      })
      .catch((e) => { if (live) setStatus(String((e as Error)?.message || e)); });
    return () => { live = false; };
  }, [projectId]);

  const save = async () => {
    setStatus(null);
    try {
      await saveCodingRules(rules, writeText);
      setStatus('Saved. The next coding task reads the new rules.');
    } catch (e) {
      setStatus(String((e as Error)?.message || e));
    }
  };

  const wide = useWideLayout();
  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Coding rules" />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, wide.column]} testID="coding-rules-screen">
        <Text style={styles.meta}>{`Every coding task in this project follows ${CODING_RULES_FILE}.`}</Text>
        <TextInput
          value={rules}
          onChangeText={setRules}
          multiline
          placeholder="Rules every coding task must follow, one per line"
          style={styles.input}
          accessibilityLabel="Coding rules"
          testID="coding-rules-input"
        />
        <Button title="Save rules" onPress={() => save().catch(logIgnored('save coding rules'))} testID="coding-rules-save" />
        {!!status && <Text style={styles.meta} testID="coding-rules-status">{status}</Text>}
        <WorkFolderSection />
        <ShellModeSection />
        <ScreenControlSection />
        <MailAccountSection />
        <VercelTokenSection />
        <DependencyApprovalCard />
        <Text style={styles.title}>Last coding run</Text>
        <CodingBudgetCard />
        <Text style={styles.title}>Project memory</Text>
        <View testID="coding-memory">
          {memory.length === 0 ? <Text style={styles.meta} testID="coding-memory-empty">No notes yet.</Text> : null}
          {memory.map((line, i) => <Text key={`${i}-${line}`} style={styles.note}>{line}</Text>)}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.md },
  note: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md, minHeight: 160, textAlignVertical: 'top' as const },
});
