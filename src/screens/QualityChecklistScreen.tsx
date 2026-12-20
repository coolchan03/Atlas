import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../theme';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { QUALITY_CHECKLIST, QUALITY_CHECKLIST_VERSION } from './qualityChecklistItems';

const STORAGE_KEY = `atlas.qualityChecklist.${QUALITY_CHECKLIST_VERSION}`;

type CheckedMap = Record<string, boolean>;

export async function loadQualityChecklist(): Promise<CheckedMap> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CheckedMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveQualityChecklist(checked: CheckedMap): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
  } catch {
    // Storage errors do not block the checklist.
  }
}

export const QualityChecklistScreen: React.FC = () => {
  const { colors } = useTheme();
  const [checked, setChecked] = useState<CheckedMap>({});
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    loadQualityChecklist().then((value) => {
      if (active) {
        setChecked(value);
        setReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const result: Record<string, typeof QUALITY_CHECKLIST> = {};
    QUALITY_CHECKLIST.forEach((item) => {
      if (!result[item.group]) result[item.group] = [];
      result[item.group].push(item);
    });
    return result;
  }, []);

  const doneCount = useMemo(
    () => QUALITY_CHECKLIST.filter((item) => checked[item.id]).length,
    [checked],
  );

  const toggle = useCallback((id: string) => {
    setChecked((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      void saveQualityChecklist(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setChecked({});
    void saveQualityChecklist({});
  }, []);

  const copyReport = useCallback(() => {
    const lines = QUALITY_CHECKLIST.map((item) => {
      const mark = checked[item.id] ? '[x]' : '[ ]';
      return `${mark} ${item.group}: ${item.label}`;
    });
    const header = `Quality checklist ${QUALITY_CHECKLIST_VERSION}: ${doneCount}/${QUALITY_CHECKLIST.length}`;
    Clipboard.setString([header, '', ...lines].join('\n'));
    setCopied(true);
  }, [checked, doneCount]);

  if (!ready) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
        <ScreenHeader title="Quality checklist" />
        <View style={styles.center}>
          <Text style={{ color: colors.textSecondary }}>Loading checklist…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Quality checklist" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.summary, { color: colors.text }]}>
          {doneCount} of {QUALITY_CHECKLIST.length} checked
        </Text>
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          Tap an item to mark it tested. Use Copy report to share progress.
        </Text>
        {Object.keys(groups).map((group) => (
          <View key={group} style={styles.group}>
            <Text style={[styles.groupTitle, { color: colors.text }]}>{group}</Text>
            {groups[group].map((item) => (
              <TouchableOpacity
                key={item.id}
                onPress={() => toggle(item.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !!checked[item.id] }}
                testID={`quality-check-${item.id}`}
                style={[styles.item, { borderColor: colors.border, backgroundColor: colors.surface }]}
              >
                <Text style={[styles.mark, { color: checked[item.id] ? colors.primary : colors.textMuted }]}>
                  {checked[item.id] ? '✓' : '○'}
                </Text>
                <Text style={[styles.label, { color: colors.text }]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
        <View style={styles.actions}>
          <TouchableOpacity onPress={copyReport} testID="quality-check-copy" style={[styles.action, { borderColor: colors.border }]}>
            <Text style={{ color: colors.text }}>{copied ? 'Copied' : 'Copy report'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={reset} testID="quality-check-reset" style={[styles.action, { borderColor: colors.border }]}>
            <Text style={{ color: colors.text }}>Reset</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  summary: { ...TYPOGRAPHY.h2 },
  small: { ...TYPOGRAPHY.bodySmall },
  group: { gap: SPACING.sm },
  groupTitle: { ...TYPOGRAPHY.h3 },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 8, padding: SPACING.md },
  mark: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  label: { ...TYPOGRAPHY.body, flex: 1 },
  actions: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
});
