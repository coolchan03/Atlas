import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { useTripStore, type SavedTrip } from './tripStore';
import { TripPlanView } from './TripPlanView';
import { TRAVEL_MODES, isoDateAfter, planTrip, type TravelMode } from './tripPlanner';
import { createStyles } from './VacationBasicsScreen.styles';
import { ConnectButton } from '../connect/ConnectButton';

/**
 * Trip planner: say where you are going, when, and how you travel, and it builds the phrases
 * you need for that trip (rules, offline). Trips are saved with their questions and notes.
 * Planning logic lives in tripPlanner.ts; the saved trips live in tripStore.ts.
 */
export const VacationBasicsScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const trips = useTripStore((s) => s.trips);
  const addTrip = useTripStore((s) => s.addTrip);
  const setActiveTrip = useTripStore((s) => s.setActive);
  const [openId, setOpenId] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [mode, setMode] = useState<TravelMode>('train');
  const [startDate, setStartDate] = useState(() => isoDateAfter(7));
  const [concerns, setConcerns] = useState('');
  const [error, setError] = useState<string | null>(null);

  const open: SavedTrip | undefined = trips.find((t) => t.id === openId);

  const plan = () => {
    const input = { city: city.trim(), country: country.trim(), mode, startDate: startDate.trim(), concerns: concerns.trim() };
    const check = planTrip(input);
    if (!check.ok) { setError(check.error); return; }
    setError(null);
    const id = addTrip(input);
    setActiveTrip(id);
    setOpenId(id);
    setCity(''); setConcerns('');
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityLabel="Back" onPress={() => (open ? setOpenId(null) : navigation.goBack())} style={styles.backButton}>
        <Icon name="arrow-left" size={22} color={colors.text} />
      </TouchableOpacity>
      <Text style={styles.title}>Trip planner</Text>
      <ConnectButton />
    </View>
  );

  if (open) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {header}
        <TripPlanView trip={open} onBack={() => setOpenId(null)} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {header}
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Tell it where you are going, when, and how you travel. You get the phrases for that trip, offline, and you can keep notes and questions on it.
        </Text>
        <View style={styles.section}>
          <TextInput value={city} onChangeText={setCity} placeholder="City, e.g. Frankfurt" placeholderTextColor={colors.textMuted}
            style={styles.input} accessibilityLabel="City" testID="trip-city" />
          <TextInput value={country} onChangeText={setCountry} placeholder="Country, e.g. Germany" placeholderTextColor={colors.textMuted}
            style={styles.input} accessibilityLabel="Country" testID="trip-country" />
          <TextInput value={startDate} onChangeText={setStartDate} placeholder="Start date YYYY-MM-DD" placeholderTextColor={colors.textMuted}
            style={styles.input} accessibilityLabel="Start date" testID="trip-date" />
          <View style={styles.modeRow}>
            {TRAVEL_MODES.map((m) => (
              <TouchableOpacity key={m.id} onPress={() => setMode(m.id)} accessibilityLabel={m.label}
                style={[styles.chip, m.id === mode && styles.chipOn]}>
                <Text style={m.id === mode ? styles.chipTextOn : styles.chipText}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput value={concerns} onChangeText={setConcerns} placeholder="Questions or worries, e.g. Is the train station far from the hotel?"
            placeholderTextColor={colors.textMuted} multiline style={styles.input} accessibilityLabel="Questions" testID="trip-concerns" />
          {!!error && <Text style={styles.intro} testID="trip-error">{error}</Text>}
          <TouchableOpacity onPress={plan} style={styles.primaryButton} testID="trip-plan-button">
            <Text style={styles.primaryButtonText}>Plan my phrases</Text>
          </TouchableOpacity>
        </View>

        {trips.length > 0 && <Text style={styles.sectionTitle}>Saved trips</Text>}
        {trips.map((t) => (
          <TouchableOpacity key={t.id} onPress={() => setOpenId(t.id)} style={styles.trip} testID={`trip-open-${t.id}`}>
            <Text style={styles.text}>{t.city}, {t.country}</Text>
            <Text style={styles.hint}>{t.mode} · {t.startDate} · {t.notes.length} notes</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};
