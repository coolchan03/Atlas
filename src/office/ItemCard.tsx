import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { useArtifacts, type Artifact } from '../artifacts/store';
import { readApp, runApp } from '../miniapps/apps';
import { cardsFromDocument, cardsFromGraph } from '../cards/cards';
import { useCards } from '../cards/store';
import type { Graph } from '../graph/graph';
import { computeSheet, setCells, type Sheet } from './sheet';
import { deckToMarkdown, type Deck } from './slides';

/** What each kind shows when opened and how it is changed by hand. The AI changes the same data through the office tools. */
function Body({ artifact, say }: { artifact: Artifact; say: (m: string) => void }) {
  const { colors } = useTheme();
  const stored = artifact.kind === 'document' ? (JSON.parse(artifact.data).text as string) : '';
  const [draft, setDraft] = useState(stored);
  // When the stored text changes from outside (the AI edited it, or an earlier version was restored) the box shows it. A save made here is not "outside".
  const lastSeen = useRef(stored);
  useEffect(() => { if (stored !== lastSeen.current) { lastSeen.current = stored; setDraft(stored); } }, [stored]);
  const [cell, setCell] = useState({ address: '', value: '' });
  const [form, setForm] = useState<Record<string, string>>({});
  const [result, setResult] = useState('');
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];
  const update = useArtifacts.getState().update;

  if (artifact.kind === 'document') {
    return (<>
      <TextInput value={draft} onChangeText={setDraft} multiline style={[...field, styles.big]} testID="item-document-text" />
      <Button title="Save" onPress={() => { lastSeen.current = draft; update(artifact.id, { data: JSON.stringify({ text: draft }), note: 'edited by hand' }); say('Saved.'); }} testID="item-save" />
    </>);
  }
  if (artifact.kind === 'sheet') {
    const sheet = JSON.parse(artifact.data) as Sheet;
    const c = computeSheet(sheet);
    return (<>
      {c.values.length === 0 && <Text style={meta}>Empty. Type a cell such as A1 and a value or a formula such as =SUM(A1:A9).</Text>}
      {c.values.slice(0, 40).map((row, y) => <Text key={`r${y}`} style={text} testID={`item-sheet-row-${y}`}>{row.map((v) => (v === null ? '' : String(v))).join('  |  ')}</Text>)}
      {Object.entries(c.errors).map(([a, e]) => <Text key={a} style={meta}>{a}: {e}</Text>)}
      <TextInput value={cell.address} onChangeText={(address) => setCell({ ...cell, address })} placeholder="Cell, such as B2" autoCapitalize="characters" style={field} testID="item-cell-address" />
      <TextInput value={cell.value} onChangeText={(value) => setCell({ ...cell, value })} placeholder="Value or =formula" autoCapitalize="none" style={field} testID="item-cell-value" />
      <Button title="Set cell" onPress={() => { const r = setCells(sheet, { [cell.address]: cell.value }); if ('error' in r) say(r.error); else { update(artifact.id, { data: JSON.stringify(r.sheet), note: 'edited by hand' }); say('Cell set.'); } }} testID="item-set-cell" />
    </>);
  }
  if (artifact.kind === 'slides') return <Text style={text} testID="item-slides">{deckToMarkdown(JSON.parse(artifact.data) as Deck)}</Text>;
  if (artifact.kind === 'app') {
    const def = readApp(artifact);
    if (!def) return <Text style={meta}>This app could not be read.</Text>;
    return (<>
      <Text style={meta}>{def.description}</Text>
      {Object.entries(def.input).map(([name, s]) => (
        <View key={name}>
          <Text style={meta}>{name}{s.required ? '' : ' (optional)'}</Text>
          <TextInput value={form[name] ?? ''} onChangeText={(v) => setForm({ ...form, [name]: v })} keyboardType={s.type === 'number' || s.type === 'integer' ? 'numeric' : 'default'} autoCapitalize="none" style={field} testID={`item-app-${name}`} />
        </View>
      ))}
      <Button title="Run" onPress={() => { const r = runApp(def, Object.fromEntries(Object.entries(form).filter(([, v]) => v !== ''))); setResult(r.ok ? r.text : `Could not run: ${r.error}`); useArtifacts.getState().open(artifact.id); }} testID="item-app-run" />
      {!!result && <Text style={text} testID="item-app-result">{result}</Text>}
    </>);
  }
  return <Text style={text} testID="item-raw">{artifact.data.length > 1500 ? `${artifact.data.slice(0, 1500)}…` : artifact.data}</Text>;
}

/** Review cards from a document or graph, saved to the Review cards deck. Says what happened. */
function makeCards(a: Artifact): string {
  const deck = `${a.kind === 'graph' ? 'Knowledge graph' : 'Document'} "${a.title.slice(0, 40)}"`;
  const made = a.kind === 'graph' ? cardsFromGraph(JSON.parse(a.data) as Graph) : cardsFromDocument((JSON.parse(a.data) as { text: string }).text, a.title);
  if (!made.length) return 'No cards could be made: the text has no headed sections or "term: meaning" lines.';
  const added = useCards.getState().add(deck, a.kind === 'graph' ? 'graph' : 'document', made);
  return added ? `${added} card${added === 1 ? '' : 's'} added. Review them under Settings, Review cards.` : 'Those cards are already in Review cards.';
}

/** One saved item: open it, change it, mark it a favourite, copy it, go back to an earlier version, or delete it (after asking). */
export function ItemCard({ artifact }: { artifact: Artifact }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const store = useArtifacts.getState();
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const confirmDelete = () => Alert.alert(`Delete ${artifact.title}?`, 'It and its earlier versions are removed.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => store.remove(artifact.id) }]);
  return (
    <Card style={styles.card} testID={`item-${artifact.id}`}>
      <Text style={{ color: colors.text, ...TYPOGRAPHY.body }}>{artifact.favorite ? '★ ' : ''}{artifact.title}</Text>
      <Text style={meta}>{artifact.kind} · changed {new Date(artifact.updatedAt).toISOString().slice(0, 10)}</Text>
      <Button title={open ? 'Close' : 'Open'} variant="outline" onPress={() => { setOpen(!open); if (!open) store.open(artifact.id); }} testID={`item-open-${artifact.id}`} />
      {open && (
        <View style={styles.body}>
          <Body key={artifact.kind === 'document' ? 'document' : artifact.updatedAt} artifact={artifact} say={setMessage} />
          {!!message && <Text style={meta} testID="item-message">{message}</Text>}
          <View style={styles.row}>
            <Button title={artifact.favorite ? 'Unfavourite' : 'Favourite'} variant="outline" onPress={() => store.setFavorite(artifact.id, !artifact.favorite)} testID="item-favorite" />
            <Button title="Copy" variant="outline" onPress={() => { store.duplicate(artifact.id); setMessage('Copied.'); }} testID="item-copy" />
            {(artifact.kind === 'document' || artifact.kind === 'graph') && <Button title="Make review cards" variant="outline" onPress={() => setMessage(makeCards(artifact))} testID="item-cards" />}
            <Button title="Delete" variant="outline" onPress={confirmDelete} testID="item-delete" />
          </View>
          {artifact.versions.length > 0 && <Text style={meta}>Earlier versions</Text>}
          {artifact.versions.map((v, i) => <Button key={`${v.at}-${i}`} title={`Go back to ${new Date(v.at).toISOString().slice(0, 16).replace('T', ' ')}${v.note ? ` (${v.note})` : ''}`} variant="outline" onPress={() => { store.restore(artifact.id, i); setMessage('Went back.'); }} testID={`item-version-${i}`} />)}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  body: { gap: SPACING.sm },
  row: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  input: { borderWidth: 1, padding: SPACING.sm },
  big: { minHeight: 200, textAlignVertical: 'top' },
});
