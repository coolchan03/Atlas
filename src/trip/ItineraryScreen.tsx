import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { findCities } from './geo';
import { locate, suggestPlaces } from './service';
import { useTrips } from './store';
import { ACTIVITIES, packingList, planTrip, type Mode } from './trip';

const MODES: Array<{ id: Mode; label: string }> = [{ id: 'walk', label: 'On foot' }, { id: 'transit', label: 'Public transport' }, { id: 'car', label: 'Car' }];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Plan the days of a trip: places in a sensible order with times, what did not fit, and what to pack. Works with no internet; the AI only suggests places. */
export const ItineraryScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const store = useTrips();
  const trip = store.trips.find((t) => t.id === store.activeId) ?? store.trips[0];
  const [city, setCity] = useState('');
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('90');
  const [ideas, setIdeas] = useState<Array<{ name: string; minutes: number }>>([]);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const input = { color: colors.text, borderColor: colors.border, ...TYPOGRAPHY.body };
  const days = trip?.days ?? 3;
  const plan = useMemo(() => (trip ? planTrip({ destination: trip.destination, days, mode: trip.mode ?? 'walk', startHour: trip.startHour ?? 9, endHour: trip.endHour ?? 18, places: trip.places ?? [] }) : null), [trip, days]);

  if (!trip) return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Plan the days" />
      <View style={styles.body}><Text style={text} testID="it-no-trip">Start a trip in Trip kit first.</Text><Button title="Open Trip kit" onPress={() => navigation.navigate('Trip')} testID="it-open-trip" /></View>
    </SafeAreaView>
  );

  const set = (patch: Parameters<typeof store.update>[1]): void => store.update(trip.id, patch);
  const toggleActivity = (a: string): void => set({ activities: (trip.activities ?? []).includes(a) ? (trip.activities ?? []).filter((x) => x !== a) : [...(trip.activities ?? []), a] });
  const add = (n: string, m: number): void => { if (n.trim()) store.addPlace(trip.id, { name: n.trim(), minutes: Math.min(480, Math.max(10, m || 90)) }); };
  const ask = (): void => {
    setBusy('Asking the AI for ideas...'); setNote('');
    suggestPlaces({ where: trip.destination?.name ?? trip.name, activities: trip.activities ?? [], days }).then(setIdeas).catch((e) => setNote(String((e as Error)?.message ?? e))).finally(() => setBusy(''));
  };
  const findPositions = (): void => {
    setBusy('Looking in your offline maps...');
    const todo = (trip.places ?? []).filter((p) => p.lat === undefined);
    locate(todo.map((p) => p.name), trip.destination).then((found) => {
      useTrips.setState((s) => ({ trips: s.trips.map((t) => (t.id === trip.id ? { ...t, places: (t.places ?? []).map((p) => (found[p.name] ? { ...p, ...found[p.name] } : p)) } : t)) }));
      setNote(`${Object.keys(found).length} of ${todo.length} places were found in an offline map. The others stay in the order you gave.`);
    }).finally(() => setBusy(''));
  };
  const addPacking = (): void => { const n = store.addPackMany(trip.id, packingList({ days, month: trip.month, activities: trip.activities ?? [] })); setNote(`${n} item${n === 1 ? '' : 's'} added to the packing list in Trip kit.`); };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Plan the days" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Planning for {trip.name}. Add the places you want to see; Atlas puts nearby ones on the same day and works out the times. Distances are straight-line estimates, so check real routes before you go.</Text>
        <Card title="The trip">
          <View style={styles.row}>
            <Button title="-" size="small" variant="outline" onPress={() => set({ days: Math.max(1, days - 1) })} testID="it-days-down" />
            <Text style={text} testID="it-days">{days} day{days === 1 ? '' : 's'}</Text>
            <Button title="+" size="small" variant="outline" onPress={() => set({ days: Math.min(30, days + 1) })} testID="it-days-up" />
          </View>
          <View style={styles.row}>{MODES.map((m) => <Button key={m.id} title={m.label} size="small" variant="outline" active={(trip.mode ?? 'walk') === m.id} onPress={() => set({ mode: m.id })} testID={`it-mode-${m.id}`} />)}</View>
          <View style={styles.row}>{ACTIVITIES.map((a) => <Button key={a} title={a} size="small" variant="outline" active={(trip.activities ?? []).includes(a)} onPress={() => toggleActivity(a)} testID={`it-activity-${a}`} />)}</View>
          <View style={styles.row}>
            <Button title="Earlier" size="small" variant="ghost" onPress={() => set({ month: ((trip.month ?? new Date().getMonth() + 1) + 10) % 12 + 1 })} testID="it-month-down" />
            <Text style={meta} testID="it-month">Month: {MONTHS[(trip.month ?? new Date().getMonth() + 1) - 1]}</Text>
            <Button title="Later" size="small" variant="ghost" onPress={() => set({ month: (trip.month ?? new Date().getMonth() + 1) % 12 + 1 })} testID="it-month-up" />
          </View>
          <TextInput style={[styles.input, input]} value={city} onChangeText={setCity} placeholder={trip.destination ? `Destination: ${trip.destination.name}` : 'Destination city (from the built-in list)'} placeholderTextColor={colors.textMuted} testID="it-city" />
          <View style={styles.row}>{findCities(city, 4).map((c) => <Button key={`${c.name}${c.country}`} title={`${c.name}, ${c.country}`} size="small" variant="outline" onPress={() => { set({ destination: { name: c.name, lat: c.lat, lon: c.lon } }); setCity(''); }} testID={`it-city-${c.name}`} />)}</View>
        </Card>
        <Card title="Places">
          {(trip.places ?? []).map((p) => (
            <View key={p.id} style={styles.row}>
              <Text style={[meta, styles.grow]}>{p.name} · {p.minutes} min{p.lat === undefined ? ' · no position' : ''}</Text>
              <Button title="Remove" size="small" variant="ghost" onPress={() => store.removePlace(trip.id, p.id)} testID={`it-remove-${p.name}`} />
            </View>
          ))}
          <View style={styles.row}>
            <TextInput style={[styles.input, styles.grow, input]} value={name} onChangeText={setName} placeholder="A place" placeholderTextColor={colors.textMuted} testID="it-place" />
            <TextInput style={[styles.input, styles.small, input]} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" testID="it-minutes" />
          </View>
          <View style={styles.row}>
            <Button title="Add" size="small" disabled={!name.trim()} onPress={() => { add(name, Number(minutes)); setName(''); }} testID="it-add" />
            <Button title="Suggest places (AI)" size="small" variant="outline" disabled={!!busy} onPress={ask} testID="it-suggest" />
            <Button title="Find positions in offline maps" size="small" variant="outline" disabled={!!busy || !trip.destination} onPress={findPositions} testID="it-locate" />
          </View>
          {!!busy && <Text style={meta} testID="it-busy">{busy}</Text>}
          {ideas.length > 0 && <Text style={meta}>Ideas from the AI. Check that they exist and are open before you rely on them.</Text>}
          {ideas.map((i) => <Button key={i.name} title={`Add ${i.name}`} size="small" variant="outline" onPress={() => { add(i.name, i.minutes); setIdeas(ideas.filter((x) => x.name !== i.name)); }} testID={`it-idea-${i.name}`} />)}
        </Card>
        {plan && plan.days.map((d) => (
          <Card key={d.day} title={`Day ${d.day}`} testID={`it-day-${d.day}`}>
            {d.stops.map((s) => <Text key={s.place.id} style={text}>{s.arrive}-{s.leave}  {s.place.name}{s.travelMinutes ? ` (${s.travelMinutes} min to get there)` : ''}</Text>)}
          </Card>
        ))}
        {plan && plan.leftOut.length > 0 && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="it-left-out">Did not fit: {plan.leftOut.map((p) => p.name).join(', ')}</Text>}
        {plan && (trip.places ?? []).length > 0 && plan.warnings.map((w) => <Text key={w} style={meta}>{w}</Text>)}
        <Button title="Add packing suggestions to my list" variant="outline" onPress={addPacking} testID="it-pack" />
        {!!note && <Text style={meta} testID="it-note">{note}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm },
  small: { width: 70 },
});
