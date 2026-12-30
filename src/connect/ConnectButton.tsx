/** The button every screen carries: ask a model about it, take it to a team or a round table, or carry on in a related screen. */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AppSheet } from '../components/AppSheet';
import { SPACING, TYPOGRAPHY } from '../constants';
import { isScreenShown } from '../platform/featureSupport';
import { useTheme } from '../theme';
import { areaFor, type Area } from './screenLinks';
import { startChatWith } from './startChat';
import { useNearbyNavigation, useNearbyRouteName } from './navigationContexts';

type Navigation = { navigate: (name: string, params?: object) => void };

const Row: React.FC<{ icon: string; label: string; testID: string; onPress: () => void }> = ({ icon, label, testID, onPress }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} testID={testID} accessibilityRole="button" style={[styles.row, { borderColor: colors.border }]}>
      <Icon name={icon} size={16} color={colors.primary} />
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const Sheet: React.FC<{ area: Area; route: string; title: string; navigation: Navigation; onClose: () => void }> = ({ area, route, title, navigation, onClose }) => {
  const ask = `${area.ask}${title ? ` (${title})` : ''}: `;
  const go = (open: () => void) => () => { onClose(); open(); };
  return (
    <AppSheet visible onClose={onClose} title="Connect" enableDynamicSizing>
      <View style={styles.list}>
        <Row icon="message-circle" label="Ask the assistant" testID="connect-chat" onPress={go(() => startChatWith(navigation, { starter: ask, tools: area.tools }))} />
        <Row icon="users" label="Ask a team" testID="connect-team" onPress={go(() => navigation.navigate('Teams', { shared: ask }))} />
        {route !== 'Roundtable' && <Row icon="mic" label="Talk it over at a round table" testID="connect-roundtable" onPress={go(() => navigation.navigate('Roundtable', { topic: title }))} />}
        {area.related.filter(([name]) => name !== route && isScreenShown(name)).map(([name, label]) => (
          <Row key={`${name}-${label}`} icon="arrow-right" label={label} testID={`connect-${name}`} onPress={go(() => navigation.navigate(name))} />
        ))}
      </View>
    </AppSheet>
  );
};

export const ConnectButton: React.FC<{ title?: string }> = ({ title = '' }) => {
  const navigation = useNearbyNavigation();
  const route = useNearbyRouteName();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const area = areaFor(route);
  if (!navigation || !route || !area) return null;
  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} testID="screen-connect" accessibilityRole="button" accessibilityLabel="Connect: ask the assistant or carry this elsewhere" style={styles.button}>
        <Icon name="message-circle" size={20} color={colors.primary} />
      </TouchableOpacity>
      {open && <Sheet area={area} route={route} title={title} navigation={navigation} onClose={() => setOpen(false)} />}
    </>
  );
};

const styles = StyleSheet.create({
  button: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center' },
  list: { padding: SPACING.lg, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md },
  label: { ...TYPOGRAPHY.body, flexShrink: 1 },
});
