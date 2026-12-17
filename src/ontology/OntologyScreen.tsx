import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { useOntology } from './ontologyStore';
import { addThing, describeThing, linkThings, removeThing, THING_KINDS, type ThingKind } from './graph';

/**
 * People, projects and places: the map Atlas keeps across chats. Lists every thing by kind with its links, adds a thing or a
 * link by hand, and removes either. The model fills it from chats through the ontology tool.
 */
export const OntologyScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout();
  const things = useOntology((s) => s.things);
  const links = useOntology((s) => s.links);
  const apply = useOntology((s) => s.apply);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ThingKind>('person');
  const [relation, setRelation] = useState('');
  const [to, setTo] = useState('');
  const [message, setMessage] = useState('');
  const graph = useMemo(() => ({ things, links }), [things, links]);
  const sorted = useMemo(() => [...things].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)), [things]);

  const run = (change: () => void, done: string) => {
    try { change(); setMessage(done); setName(''); setRelation(''); setTo(''); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };
  const add = () => run(() => apply((g) => (relation.trim() && to.trim()
    ? linkThings(addThing(g, { name, kind }), { from: name, relation, to })
    : addThing(g, { name, kind }))), relation.trim() && to.trim() ? 'Linked.' : 'Added.');
  const confirmRemove = (thingName: string) => Alert.alert(`Forget ${thingName}?`, 'Its links go too.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Forget', style: 'destructive', onPress: () => apply((g) => removeThing(g, thingName)) },
  ]);
  const input = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="People, projects and places" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled" testID="ontology-screen">
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <TextInput style={input} value={name} onChangeText={setName} placeholder="Name, like Mara or Lighthouse" placeholderTextColor={colors.textMuted} testID="ontology-name" />
          <View style={styles.kinds}>
            {THING_KINDS.map((k) => (
              <TouchableOpacity key={k} accessibilityRole="button" accessibilityState={{ selected: kind === k }} onPress={() => setKind(k)}
                style={[styles.kind, { borderColor: kind === k ? colors.primary : colors.border }]} testID={`ontology-kind-${k}`}>
                <Text style={[styles.meta, { color: kind === k ? colors.primary : colors.textSecondary }]}>{k}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput style={input} value={relation} onChangeText={setRelation} placeholder="Link (optional), like works on" placeholderTextColor={colors.textMuted} testID="ontology-relation" />
          <TextInput style={input} value={to} onChangeText={setTo} placeholder="To what, like Lighthouse" placeholderTextColor={colors.textMuted} testID="ontology-to" />
          <Button title="Add" onPress={add} disabled={!name.trim()} testID="ontology-add" />
          {message ? <Text style={[styles.meta, { color: colors.textSecondary }]} testID="ontology-message">{message}</Text> : null}
        </View>
        {!sorted.length ? (
          <EmptyState icon="share-2" title="Nothing here yet" body="Atlantis adds the people, projects and places that come up in chats. You can add them here too." testID="ontology-empty" />
        ) : sorted.map((t) => (
          <View key={t.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`ontology-${t.id}`}>
            <Text style={[styles.text, { color: colors.text }]}>{describeThing(graph, t.name)}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => confirmRemove(t.name)}>
              <Text style={[styles.link, { color: colors.error }]}>Forget</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.md, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  kind: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  text: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.bodySmall },
  link: { ...TYPOGRAPHY.bodySmall },
});
