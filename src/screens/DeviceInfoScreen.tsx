import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { Card } from '../components';
import { BuildFeaturesCard } from '../components/BuildFeaturesCard';
import { ElsewhereFeaturesCard } from '../components/ElsewhereFeaturesCard';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { useWideLayout } from '../hooks/useWideLayout';
import { SIZES } from '../design/tokens';
import { useAppStore } from '../stores';
import { hardwareService } from '../services';
import { ConnectButton } from '../connect/ConnectButton';

export const DeviceInfoScreen: React.FC = () => {
  const navigation = useNavigation();
  const { deviceInfo } = useAppStore();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(920);

  const totalRamGB = hardwareService.getTotalMemoryGB();
  const deviceTier = hardwareService.getDeviceTier();

  // Live per-process memory (os_proc): available, footprint, and the derived LIMIT.
  // The LIMIT (available + footprint) is what iOS actually caps this app at — the real
  // reason a model can be refused on a high-RAM device. Total RAM alone is misleading.
  const [proc, setProc] = useState<{ availableMB: number; footprintMB: number; limitMB: number } | null>(null);
  const [procFailed, setProcFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    hardwareService.getProcessMemory()
      .then((p) => { if (alive) { setProc(p); setProcFailed(false); } })
      .catch(() => { if (alive) setProcFailed(true); });
    return () => { alive = false; };
  }, []);
  const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" testID="device-info-back"
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Device Information</Text>
        <ConnectButton />
      </View>

      <ScrollView style={styles.scrollView} contentContainerStyle={[styles.content, wide.column]}>
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Hardware</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Model</Text>
            <Text style={styles.infoValue}>{deviceInfo?.deviceModel}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>System</Text>
            <Text style={styles.infoValue}>
              {deviceInfo?.systemName} {deviceInfo?.systemVersion}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Total RAM</Text>
            <Text style={styles.infoValue}>{totalRamGB.toFixed(1)} GB</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Available Now</Text>
            <Text style={styles.infoValue}>{proc ? gb(proc.availableMB) : procFailed ? 'Unavailable' : '…'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>App Footprint</Text>
            <Text style={styles.infoValue}>{proc ? gb(proc.footprintMB) : procFailed ? 'Unavailable' : '…'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Process Limit</Text>
            <Text style={styles.infoValue}>{proc ? gb(proc.limitMB) : procFailed ? 'Unavailable' : '…'}</Text>
          </View>
          <View style={[styles.infoRow, styles.lastRow]}>
            <Text style={styles.infoLabel}>Device Tier</Text>
            <Text style={[styles.infoValue, styles.tierBadge]}>
              {deviceTier.charAt(0).toUpperCase() + deviceTier.slice(1)}
            </Text>
          </View>
        </Card>

        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Compatibility</Text>
          <Text style={styles.description}>
            Your device tier determines which models will run smoothly. Higher RAM allows larger, more capable models.
          </Text>

          <View style={styles.tierInfo}>
            <View style={[styles.tierItem, deviceTier === 'low' && styles.tierItemActive]}>
              <Text style={[styles.tierName, deviceTier === 'low' && styles.tierNameActive]}>Low</Text>
              <Text style={styles.tierDesc}>{'< 4GB RAM'}</Text>
              <Text style={styles.tierModels}>Small models only</Text>
            </View>
            <View style={[styles.tierItem, deviceTier === 'medium' && styles.tierItemActive]}>
              <Text style={[styles.tierName, deviceTier === 'medium' && styles.tierNameActive]}>Medium</Text>
              <Text style={styles.tierDesc}>4-6GB RAM</Text>
              <Text style={styles.tierModels}>Most models</Text>
            </View>
            <View style={[styles.tierItem, deviceTier === 'high' && styles.tierItemActive]}>
              <Text style={[styles.tierName, deviceTier === 'high' && styles.tierNameActive]}>High</Text>
              <Text style={styles.tierDesc}>{'>6GB RAM'}</Text>
              <Text style={styles.tierModels}>All models</Text>
            </View>
            <View style={[styles.tierItem, deviceTier === 'flagship' && styles.tierItemActive]}>
              <Text style={[styles.tierName, deviceTier === 'flagship' && styles.tierNameActive]}>Flagship</Text>
              <Text style={styles.tierDesc}>{'8GB+ RAM'}</Text>
              <Text style={styles.tierModels}>All models + largest</Text>
            </View>
          </View>
        </Card>
        <Card style={styles.section}>
          <BuildFeaturesCard />
        </Card>
        <Card style={styles.section}>
          <ElsewhereFeaturesCard />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.small,
    zIndex: 1,
    gap: SPACING.md,
  },
  backButton: {
    minWidth: SIZES.touchTarget,
    minHeight: SIZES.touchTarget,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  title: {
    ...TYPOGRAPHY.h2,
    flex: 1,
    color: colors.text,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  section: {
    marginBottom: SPACING.lg,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    color: colors.text,
    marginBottom: SPACING.md,
  },
  description: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.lg,
  },
  infoRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  infoLabel: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
  },
  infoValue: {
    ...TYPOGRAPHY.body,
    color: colors.text,
  },
  tierBadge: {
    ...TYPOGRAPHY.label,
    textTransform: 'uppercase' as const,
    backgroundColor: `${colors.primary  }20`,
    color: colors.primary,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: 6,
    overflow: 'hidden' as const,
  },
  tierInfo: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
  },
  tierItem: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRadius: 8,
    padding: SPACING.md,
    alignItems: 'center' as const,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tierItemActive: {
    borderColor: colors.primary,
    backgroundColor: 'transparent',
  },
  tierName: {
    ...TYPOGRAPHY.body,
    color: colors.text,
    marginBottom: SPACING.xs,
  },
  tierNameActive: {
    color: colors.primary,
  },
  tierDesc: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    marginBottom: SPACING.xs,
  },
  tierModels: {
    ...TYPOGRAPHY.meta,
    color: colors.textSecondary,
    textAlign: 'center' as const,
  },
});
