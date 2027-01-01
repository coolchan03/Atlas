/**
 * One screen with tabs that reuses existing tools inside it. Each tab shows a tool that already exists (its own screen
 * or an editor widget), so a person finds related tools in one place without a second copy of any of them.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES, radius } from '../design/tokens';
import { ConnectButton } from '../connect/ConnectButton';

export interface HubTab {
  id: string;
  label: string;
  icon: string;
  /** Draws the tab's content. Called only for the tab on screen. */
  render: () => React.ReactNode;
}

interface Props {
  title: string;
  tabs: HubTab[];
  /** Used for the screen and tab testIDs, e.g. `code-workspace`. */
  testID: string;
}

/** A titled screen with a row of tabs. Open it at a tab with the route param `tab`. */
export const HubScreen: React.FC<Props> = ({ title, tabs, testID }) => {
  const { colors, shape } = useTheme();
  const navigation = useNavigation<any>();
  const params = (useRoute<any>().params ?? {}) as { tab?: string };
  const [active, setActive] = useState<string>(() => (params.tab && tabs.some((t) => t.id === params.tab) ? params.tab : tabs[0]?.id ?? ''));
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']} testID={testID}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" testID={`${testID}-back`} onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="arrow-left" size={SIZES.icon.md} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} accessibilityRole="header" accessibilityLabel={title}>{title}</Text>
        <ConnectButton />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.tabBar, { borderBottomColor: colors.border }]}
        contentContainerStyle={styles.tabRow} accessibilityRole="tablist">
        {tabs.map((t) => {
          const on = t.id === current?.id;
          return (
            <TouchableOpacity key={t.id} testID={`${testID}-tab-${t.id}`} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={t.label} onPress={() => setActive(t.id)}
              style={[styles.tab, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.surfaceHover : colors.surface, borderRadius: radius('pill', shape.radius) }]}>
              <Icon name={t.icon} size={SIZES.icon.sm} color={on ? colors.primary : colors.textSecondary} />
              <Text style={[styles.tabText, { color: on ? colors.primary : colors.text }]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={styles.body} testID={`${testID}-body-${current?.id ?? 'none'}`}>
        {current ? current.render() : null}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: SIZES.topBar, paddingHorizontal: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  tabBar: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  tabRow: { gap: SPACING.xs, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  tab: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  tabText: { ...TYPOGRAPHY.bodySmall },
  body: { flex: 1, minHeight: 0 },
});
