import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useOffGrid } from '../atlasTools/offGridState';
import type { LearnReport } from './store';
import { webSourceCount, webStatus, webUsedLine } from './webStatus';

/** Says plainly whether this subject is learning from the internet, and how much of what it used so far came from there. */
export const WebStatusCard: React.FC<{ useWeb: boolean; reports?: LearnReport[] }> = ({ useWeb, reports }) => {
  const { colors } = useTheme();
  const offGrid = useOffGrid((s) => s.on);
  const status = webStatus(useWeb, offGrid);
  const tone = status.state === 'on' ? colors.primary : status.state === 'blocked' ? colors.error : colors.textMuted;
  return (
    <View testID="web-status" style={[styles.box, { borderColor: tone }]}>
      <View style={styles.head}>
        <Icon name={status.state === 'on' ? 'globe' : 'wifi-off'} size={16} color={tone} />
        <Text style={[styles.title, { color: colors.text }]}>{status.headline}</Text>
      </View>
      <Text style={[styles.body, { color: colors.textSecondary }]}>{status.detail}</Text>
      <Text testID="web-status-used" style={[styles.body, { color: colors.textSecondary }]}>{webUsedLine(webSourceCount(reports))}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 4, padding: SPACING.md, gap: SPACING.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.label },
  body: { ...TYPOGRAPHY.body },
});
