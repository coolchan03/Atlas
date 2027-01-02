/** The button every screen carries: ask a model about it, take it to a team or a round table, or carry on in a related screen. */
import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AppSheet } from '../components/AppSheet';
import { SPACING } from '../constants';
import { isScreenShown } from '../platform/featureSupport';
import { useTheme } from '../theme';
import { ConnectRow } from './ConnectRow';
import { RecordRows } from './RecordRows';
import { areaFor, type Area } from './screenLinks';
import { recordKeys } from './screenRecords';
import { startChatWith } from './startChat';
import { useNearbyNavigation, useNearbyRouteName, useNearbyRouteParams } from './navigationContexts';

type Navigation = { navigate: (name: string, params?: object) => void };

const Sheet: React.FC<{ area: Area; route: string; title: string; navigation: Navigation; onClose: () => void }> = ({ area, route, title, navigation, onClose }) => {
  const projectId = useNearbyRouteParams<{ projectId?: string }>()?.projectId;
  const where = title ? ` (${title})` : '';
  const ask = `${area.ask}${where}: `;
  const go = (open: () => void) => () => { onClose(); open(); };
  const askAboutRecords = (records: string) => {
    const screen = title || route;
    go(() => startChatWith(navigation, { starter: `${area.ask}. This is what is saved on the ${screen} screen:\n\n${records}\n\nMy question: `, tools: area.tools }))();
  };
  return (
    <AppSheet visible onClose={onClose} title="Connect" enableDynamicSizing>
      <View style={styles.list}>
        <ConnectRow icon="message-circle" label="Ask the assistant" testID="connect-chat" onPress={go(() => startChatWith(navigation, { starter: ask, tools: area.tools }))} />
        <ConnectRow icon="users" label="Ask a team" testID="connect-team" onPress={go(() => navigation.navigate('Teams', { shared: ask }))} />
        {route !== 'Roundtable' && <ConnectRow icon="mic" label="Talk it over at a round table" testID="connect-roundtable" onPress={go(() => navigation.navigate('Roundtable', { topic: title }))} />}
        {recordKeys(route).length > 0 && <RecordRows route={route} projectId={projectId} onAsk={askAboutRecords} />}
        {area.related.filter(([name]) => name !== route && isScreenShown(name)).map(([name, label]) => (
          <ConnectRow key={`${name}-${label}`} icon="arrow-right" label={label} testID={`connect-${name}`} onPress={go(() => navigation.navigate(name))} />
        ))}
      </View>
    </AppSheet>
  );
};

/** `color` is for headers with their own background, where the theme's accent would not show. */
export const ConnectButton: React.FC<{ title?: string; color?: string }> = ({ title = '', color }) => {
  const navigation = useNearbyNavigation();
  const route = useNearbyRouteName();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const area = areaFor(route);
  if (!navigation || !route || !area) return null;
  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} testID="screen-connect" accessibilityRole="button" accessibilityLabel="Connect: ask the assistant or carry this elsewhere" style={styles.button}>
        <Icon name="message-circle" size={20} color={color ?? colors.primary} />
      </TouchableOpacity>
      {open && <Sheet area={area} route={route} title={title} navigation={navigation} onClose={() => setOpen(false)} />}
    </>
  );
};

const styles = StyleSheet.create({
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  list: { padding: SPACING.lg, gap: SPACING.sm },
});
