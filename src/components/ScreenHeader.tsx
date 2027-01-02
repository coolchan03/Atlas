import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useInWideFrame } from './WideFrameContext';
import { useCurrentRoute } from '../windowsHost/useCurrentRoute';
import { tabForRoute } from '../windowsHost/workspaceTabs';
import { ConnectButton } from '../connect/ConnectButton';

interface Props {
  title: string;
  /** Controls shown before the title, after the back arrow (symbols such as a book or a checkmark come first, then the title). */
  left?: React.ReactNode;
  /** Right-hand control, such as a refresh or mode button. */
  right?: React.ReactNode;
  /** Pass the night-red palette on the emergency tool screens; defaults to the app theme. */
  colors?: { text: string; border: string };
  /** What the back arrow does when it is not simply "leave this screen" (a screen with pages of its own). */
  onBack?: () => void;
}

/** The back arrow, title and optional action shared by the full-screen tools. */
export const ScreenHeader: React.FC<Props> = ({ title, left, right, colors: given, onBack }) => {
  const navigation = useNavigation<any>();
  const { colors: theme } = useTheme();
  const colors = given ?? theme;
  const inWideFrame = useInWideFrame();
  const route = useCurrentRoute();
  // A workspace tab (chat, artifact, widget, project document) has its title and close button in the tab strip,
  // so only its own controls are kept. Every other screen in the wide frame keeps its title and back arrow.
  if (inWideFrame && tabForRoute(route) !== null) {
    return <View style={styles.controls}>{left}{right}<ConnectButton title={title} /></View>;
  }
  return (
    <View style={[styles.header, { borderBottomColor: colors.border }]}>
      <TouchableOpacity style={styles.back} onPress={() => (onBack ? onBack() : navigation.goBack())} accessibilityRole="button" accessibilityLabel="Back">
        <Icon name="arrow-left" size={22} color={colors.text} />
      </TouchableOpacity>
      {left}
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]} numberOfLines={2}>{title}</Text>
      {right}
      <ConnectButton title={title} />
    </View>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderBottomWidth: 1 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: SPACING.xs },
  title: { ...TYPOGRAPHY.h2, flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs },
});
