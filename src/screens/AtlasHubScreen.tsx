import React, { useEffect, useState } from 'react';
import { StyleSheet, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';

import { OffGridCard } from '../components/OffGridCard';
import { deviceHasCompass } from './CompassScreen';
import { useAgentStore } from '../stores/agentStore';
import { installAtlasStarter } from '../learning/starter';
import { shownOnly } from '../platform/featureSupport';
const literalStyles = StyleSheet.create({
  s1: { flex: 1 },
  s2: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  s3: { padding: 6 },
  s4: { marginLeft: 8, flex: 1 },
  s5: { fontSize: 24, fontWeight: '700' },
  s6: { fontSize: 13 },
  s7: { padding: 12, paddingBottom: 40, width: '100%', maxWidth: 1100, alignSelf: 'center' },
  s8: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  s9: { borderWidth: 1, borderRadius: 16, padding: 16, minHeight: 112, justifyContent: 'space-between' },
  s10: { fontSize: 18, fontWeight: '700', marginTop: 10 },
  s11: { fontSize: 12, marginTop: 2 },
  s12: { marginTop: 12 },
  s13: { flexDirection: 'row', alignItems: 'center' },
  s14: { borderRadius: 12, padding: 14, marginBottom: 10 },
  s15: { flex: 1, marginLeft: 12 },
  s16: { fontSize: 16, fontWeight: '600' },
  s17: { borderRadius: 12, padding: 14 },
});


/** Atlas: everything for emergencies, travel and life off the grid, in one place. */
export const AtlasHubScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();

  const { width } = useWindowDimensions();
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const [hasCompass, setHasCompass] = useState(false);
  useEffect(() => { void deviceHasCompass().then(setHasCompass).catch(() => setHasCompass(false)); }, []);
  const activeAgentId = useAgentStore((s) => s.activeAgentId);
  const setActiveAgent = useAgentStore((s) => s.setActiveAgent);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tiles = [
    { label: 'Emergency', sub: 'Bleeding, CPR, burns, water…', icon: 'alert-octagon', color: '#B91C1C', to: 'Emergency' },
    { label: 'Survival Manual', sub: 'Water, fire, shelter, food, plants', icon: 'book-open', color: '#3F6212', to: 'SurvivalManual' },
    { label: 'Maps', sub: 'Offline maps, GPS, saved places', icon: 'map', color: '#0F766E', to: 'Maps' },
    { label: 'Phrases', sub: 'Show or speak in 10+ languages', icon: 'globe', color: '#1D4ED8', to: 'Phrases' },
    { label: 'Translator', sub: 'Text, live interpreter, conversation, camera', icon: 'repeat', color: '#0369A1', to: 'Translator' },
    { label: 'Ask a document', sub: 'Questions about one long file, answered from its passages', icon: 'file-text', color: '#4338CA', to: 'AskDocument' },
    { label: 'Long run', sub: 'Many documents, one job, worked through while you are away', icon: 'layers', color: '#4338CA', to: 'LongRun' },
    { label: 'Trip kit', sub: 'Language, money, phrases and packing for a trip', icon: 'briefcase', color: '#0E7490', to: 'Trip' },
    { label: 'Journal', sub: 'A private page for each day', icon: 'edit-3', color: '#9A3412', to: 'Journal' },
    { label: 'Time capsule', sub: 'A letter that opens on a date you choose', icon: 'archive', color: '#9A3412', to: 'TimeCapsule' },
    { label: 'Formula helper', sub: 'The AI writes a spreadsheet formula; Atlas tries it on your rows', icon: 'percent', color: '#047857', to: 'Formula' },
    { label: 'Ask my notes', sub: 'Questions about your journal, chats, recordings and trips', icon: 'search', color: '#4338CA', to: 'AskNotes' },
    { label: 'Photo studio', sub: 'A narrator for any photo, a time machine, and sketch to picture', icon: 'camera', color: '#0369A1', to: 'PhotoStudio' },
    { label: 'Roundtable', sub: 'Roles debate, work a problem, attack your plan, teach you or run a story', icon: 'message-circle', color: '#7C3AED', to: 'Roundtable' },
    { label: 'Teams', sub: 'Two or more agents review each other in rounds, with checks first', icon: 'users', color: '#4338CA', to: 'Teams' },
    { label: 'Teach it back',sub: 'Explain a topic and see which key points you missed', icon: 'users', color: '#4338CA', to: 'TeachBack' },
    { label: 'Trail', sub: 'Record a walk, lead the way back, write a journal page', icon: 'navigation', color: '#0F766E', to: 'Trail' },
    { label: 'Currency', sub: 'Convert money; rates kept on the phone', icon: 'dollar-sign', color: '#047857', to: 'Currency' },
    { label: 'Storm watch', sub: 'Is the weather turning? From the barometer', icon: 'cloud-lightning', color: '#475569', to: 'StormWatch' },
    { label: 'AI radio', sub: 'Endless songs with poems read over them', icon: 'radio', color: '#7C3AED', to: 'Radio' },
    ...(hasCompass ? [{ label: 'Compass', sub: 'Works with no signal', icon: 'compass', color: '#6D28D9', to: 'Compass' }] : []),
    { label: 'Offline Library', sub: 'Atlas packs, WikiMed, Wikipedia', icon: 'database', color: '#92400E', to: 'OfflineLibrary' },
    { label: 'Sensors', sub: 'Every sensor on this phone, live', icon: 'cpu', color: '#0E7490', to: 'Sensors' },
    { label: 'Noise Meter', sub: 'Live decibel level', icon: 'volume-2', color: '#0369A1', to: 'NoiseMeter' },
    { label: 'Metal Detector', sub: 'Magnetometer field strength', icon: 'radio', color: '#7C3AED', to: 'MetalDetector' },
    { label: 'Step Counter', sub: 'Pedometer and distance', icon: 'activity', color: '#065F46', to: 'Pedometer' },
  ];

  const addCards = async () => {
    setBusy(true);
    try {
      const r = await installAtlasStarter(setMsg);
      setMsg(`Done: ${r.added} documents added${r.skipped ? ', '.concat(String(r.skipped), ' already there') : ''}. Chats in the "Atlas - Emergency" project can quote them.`);
    } catch (e: any) { setMsg(`Could not add them: ${String(e?.message || e)}`); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={[literalStyles.s1, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={literalStyles.s2}>
        <TouchableOpacity accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={literalStyles.s3}><Icon name="arrow-left" size={22} color={colors.text} /></TouchableOpacity>
        <View style={literalStyles.s4}>
          <Text style={[{ color: colors.text }, literalStyles.s5]}>Atlas</Text>
          <Text style={[{ color: colors.textSecondary }, literalStyles.s6]}>Emergencies, travel and off-grid life. All of it works offline.</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={literalStyles.s7}>
        <View style={literalStyles.s8}>
          {shownOnly(tiles, (t) => t.to).map((t) => (
            <View key={t.to} style={[{ width: `${100 / cols}%` }, literalStyles.s3]}>
              <TouchableOpacity onPress={() => navigation.navigate(t.to)} activeOpacity={0.8}
                style={[{ backgroundColor: colors.surface, borderColor: colors.border }, literalStyles.s9]}>
                <Icon name={t.icon} size={26} color={t.color} />
                <View>
                  <Text style={[{ color: colors.text }, literalStyles.s10]}>{t.label}</Text>
                  <Text style={[{ color: colors.textSecondary }, literalStyles.s11]} numberOfLines={2}>{t.sub}</Text>
                </View>
              </TouchableOpacity>
            </View>
          ))}
        </View>

        <View style={literalStyles.s12}><OffGridCard /></View>

        <TouchableOpacity onPress={() => { setActiveAgent('atlas'); navigation.navigate('Main', { screen: 'ChatsTab' }); }}
          style={[literalStyles.s13, { backgroundColor: colors.surface }, literalStyles.s14]}>
          <Icon name="message-circle" size={20} color={colors.primary} />
          <View style={literalStyles.s15}>
            <Text style={[{ color: colors.text }, literalStyles.s16]}>Ask the Atlas agent{activeAgentId === 'atlas' ? ' (active)' : ''}</Text>
            <Text style={[{ color: colors.textSecondary }, literalStyles.s6]}>Makes Atlas the active agent and opens your chats.</Text>
          </View>
          <Icon name="chevron-right" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity onPress={addCards} disabled={busy}
          style={[literalStyles.s13, { backgroundColor: colors.surface }, literalStyles.s17]}>
          <Icon name="download" size={20} color={colors.primary} />
          <View style={literalStyles.s15}>
            <Text style={[{ color: colors.text }, literalStyles.s16]}>{busy ? 'Adding…' : 'Give the AI the emergency cards'}</Text>
            <Text style={[{ color: colors.textSecondary }, literalStyles.s6]}>{msg ?? 'Creates the "Atlas - Emergency" project with all cards and the Survival Manual so answers can quote them. Takes a minute.'}</Text>
          </View>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};
