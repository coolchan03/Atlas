/**
 * The standalone presentation: one widget on its own screen (phones, or any device when opened full screen).
 * Opened with { instanceId } to show an instance already open elsewhere (same state), or { widgetId } to start one.
 * Back keeps the instance and its unsaved edits; Close (in the frame) asks first when anything is unsaved.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { useWidgetInstances } from './instances';
import { getWidget } from './registry';
import { WidgetFrame } from './WidgetFrame';

export const WidgetScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const params = (useRoute().params ?? {}) as { instanceId?: string; widgetId?: string };
  const instanceId = useMemo(() => {
    const store = useWidgetInstances.getState();
    if (params.instanceId && store.instances[params.instanceId]) return params.instanceId;
    if (params.widgetId && getWidget(params.widgetId)) return store.open(params.widgetId);
    return undefined;
  }, [params.instanceId, params.widgetId]);
  const title = useWidgetInstances((s) => (instanceId ? getWidget(s.instances[instanceId]?.widgetId ?? '')?.title : undefined));
  const back = () => (navigation.canGoBack() ? navigation.goBack() : undefined);
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={styles.back}>
          <Icon name="arrow-left" size={SIZES.icon.md} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title ?? 'Tool'}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {instanceId
          ? <WidgetFrame instanceId={instanceId} presentation="standalone" onClosed={back} />
          : <Text style={[styles.note, { color: colors.textSecondary }]}>This tool is not available.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: SIZES.topBar, paddingHorizontal: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  content: { padding: SPACING.md, maxWidth: SIZES.readableColumn, width: '100%', alignSelf: 'center' },
  note: { ...TYPOGRAPHY.body },
});
