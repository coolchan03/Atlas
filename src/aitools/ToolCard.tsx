import React, { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { useArtifacts, type Artifact } from '../artifacts/store';
import { editToolCode, executeDef, readDef, removeTool, renameTool, setToolEnabled } from './userTools';

const versionNumber = (data: string): number | string => { try { return JSON.parse(data).version ?? '?'; } catch { return '?'; } };

/** One tool the AI made: switch it off, rename it, read and change its code (its tests must still pass), try it, go back to an earlier version, or delete it. */
export function ToolCard({ artifact }: { artifact: Artifact }) {
  const { colors } = useTheme();
  const def = readDef(artifact);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(def?.code ?? '');
  const [name, setName] = useState(def?.name ?? '');
  const [input, setInput] = useState('{}');
  const [result, setResult] = useState('');
  const [message, setMessage] = useState('');
  if (!def) return null;
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];

  const test = () => {
    try { setResult(JSON.stringify(executeDef({ code }, JSON.parse(input || '{}')), null, 1) ?? 'No result.'); } catch (e: any) { setResult(`Failed: ${String(e?.message || e)}`); }
  };
  const confirmDelete = () => Alert.alert(`Delete ${def.name}?`, 'The tool and its earlier versions are removed. Things the AI made with it are not changed.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeTool(artifact.id) }]);
  const goBack = (index: number) => { const back = useArtifacts.getState().restore(artifact.id, index); const d = back && readDef(back); if (d) { setCode(d.code); setName(d.name); setMessage(`Went back to version ${d.version}.`); } };

  return (
    <Card style={styles.card} testID={`ai-tool-${def.name}`}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={text}>{def.name}</Text>
          <Text style={meta}>{def.description}</Text>
          <Text style={meta}>Version {def.version} · {def.tests.length ? `${def.tests.length} test${def.tests.length === 1 ? '' : 's'} passed` : 'no tests: not checked'}</Text>
        </View>
        <Switch value={!artifact.disabled} onValueChange={(on) => setToolEnabled(artifact.id, on)} testID={`ai-tool-enabled-${def.name}`} accessibilityLabel={`Use ${def.name}`} />
      </View>
      <Button title={open ? 'Close' : 'Open'} variant="outline" onPress={() => setOpen(!open)} testID={`ai-tool-open-${def.name}`} />
      {open && (
        <View style={styles.body}>
          <Text style={meta}>Name</Text>
          <TextInput value={name} onChangeText={setName} autoCapitalize="none" style={field} testID="ai-tool-rename-input" />
          <Button title="Rename" variant="outline" onPress={() => setMessage(renameTool(artifact.id, name) ?? 'Renamed.')} testID="ai-tool-rename" />
          <Text style={meta}>Code (it reads input and returns a value; it can only calculate: no files, no network)</Text>
          <TextInput value={code} onChangeText={setCode} multiline autoCapitalize="none" autoCorrect={false} style={[...field, styles.code]} testID="ai-tool-code" />
          <Button title="Save the code" onPress={() => setMessage(editToolCode(artifact.id, code) ?? 'Saved as a new version.')} testID="ai-tool-save" />
          <Text style={meta}>Try it with this input (JSON)</Text>
          <TextInput value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false} style={field} testID="ai-tool-test-input" />
          <Button title="Run" variant="outline" onPress={test} testID="ai-tool-test" />
          {!!result && <Text style={text} testID="ai-tool-result">{result}</Text>}
          {!!message && <Text style={meta} testID="ai-tool-message">{message}</Text>}
          {artifact.versions.length > 0 && <Text style={meta}>Earlier versions</Text>}
          {artifact.versions.map((v, i) => (
            <View key={`${v.at}-${i}`} style={styles.row}>
              <Text style={[meta, styles.grow]}>Version {versionNumber(v.data)} · {new Date(v.at).toISOString().slice(0, 10)}</Text>
              <Button title="Go back to it" variant="outline" onPress={() => goBack(i)} testID={`ai-tool-version-${i}`} />
            </View>
          ))}
          <Button title="Delete" variant="outline" onPress={confirmDelete} testID="ai-tool-delete" />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  body: { gap: SPACING.sm },
  input: { borderWidth: 1, padding: SPACING.sm },
  code: { minHeight: 140, textAlignVertical: 'top' },
});
