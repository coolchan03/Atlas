/** The single Models hub (L24): Installed, Discover, Providers, Backup and Performance tabs over the existing model screens. */
import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootStackParamList } from '../navigation/types';
import { MyModelsScreen } from '../screens/MyModelsScreen';
import { ModelPerformancePanel } from '../components/models/ModelPerformancePanel';
import { BackupServersPanel } from './BackupServersScreen';
import { MODEL_HUB_TABS, modelHubTab, type ModelHubAction, type ModelHubTab } from './modelHub';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'ModelHub'>;

export const ModelHubScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<RootStackParamList, 'ModelHub'>>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const requested = route.params?.tab;
  const [activeTab, setActiveTab] = useState<ModelHubTab>(() => modelHubTab(requested).id);

  useEffect(() => {
    if (requested) setActiveTab(modelHubTab(requested).id);
  }, [requested]);

  const meta = modelHubTab(activeTab);
  const open = (destination: ModelHubAction['destination']) => {
    if (destination.params) (navigation as any).navigate(destination.screen, destination.params);
    else (navigation as any).navigate(destination.screen);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="model-hub">
      <ScreenHeader title="Models" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <View style={styles.top}>
        <Text style={styles.intro}>Choose a model on this device or on a remote server. Download or load it once, then pick it in any chat.</Text>
        <View style={styles.tabs} accessibilityRole="tablist" testID="model-hub-tabs">
          {MODEL_HUB_TABS.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <TouchableOpacity
                key={tab.id}
                testID={`model-hub-tab-${tab.id}`}
                accessibilityRole="tab"
                accessibilityLabel={`${tab.label}: ${tab.title}`}
                accessibilityState={{ selected }}
                onPress={() => setActiveTab(tab.id)}
                style={[styles.tab, selected && { borderColor: colors.primary, backgroundColor: colors.surfaceLight }]}
              >
                <Icon name={tab.icon} size={16} color={selected ? colors.primary : colors.textSecondary} />
                <Text style={[styles.tabText, { color: selected ? colors.primary : colors.text }]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      {meta.id === 'installed' ? (
        // One installed experience shared with the Models screen's Installed tab and the legacy My models route.
        <View style={styles.fill} testID="model-hub-panel-installed">
          <MyModelsScreen embedded />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.head} testID={`model-hub-panel-${meta.id}`}>
            <Text style={styles.title} accessibilityRole="header">{meta.title}</Text>
            <Text style={styles.description}>{meta.description}</Text>
          </View>
          {meta.id === 'performance' ? <ModelPerformancePanel /> : null}
          {meta.id === 'backup' ? <BackupServersPanel /> : null}
          {meta.actions.length > 0 ? (
            <View style={styles.list}>
              {meta.actions.map((action, index) => (
                <TouchableOpacity
                  key={action.id}
                  testID={`model-hub-action-${action.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${action.title}. ${action.description}`}
                  onPress={() => open(action.destination)}
                  style={[styles.row, index === meta.actions.length - 1 && styles.rowLast]}
                >
                  <View style={styles.rowIcon}>
                    <Icon name={action.icon} size={16} color={colors.textSecondary} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>{action.title}</Text>
                    <Text style={styles.rowDesc}>{action.description}</Text>
                  </View>
                  <Icon name="chevron-right" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1, minHeight: 0 },
  top: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, gap: SPACING.md },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  intro: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  tabs: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  tab: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget },
  tabText: { ...TYPOGRAPHY.bodySmall },
  head: { gap: SPACING.xs, marginTop: SPACING.xs },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  description: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, overflow: 'hidden' as const },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border, minHeight: SIZES.touchTarget },
  rowLast: { borderBottomWidth: 0 },
  rowIcon: { width: 28, height: 28, alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: SPACING.md },
  rowText: { flex: 1 },
  rowTitle: { ...TYPOGRAPHY.body, fontWeight: '400' as const, color: colors.text },
  rowDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: 2 },
});
