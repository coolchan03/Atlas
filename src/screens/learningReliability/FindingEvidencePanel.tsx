import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SIZES } from '../../design/tokens';
import { useTheme } from '../../theme';
import type { Finding } from '../../knowledge/schema';
import { sectionStyles as s } from './sectionStyles';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';

const styles = StyleSheet.create({
  tap: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
});

/** Read the actual record and its citations only when requested; never fabricate an evidence passage. */
export function FindingEvidencePanel({ id }: { id: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [finding, setFinding] = useState<Finding | null>(null);
  const [error, setError] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFinding(null); setError('');
    const { getFinding } = require('../../knowledge/cycles') as typeof import('../../knowledge/cycles');
    getFinding(id).then(f => {
      if (!live) return;
      setFinding(f);
      if (!f) setError('The underlying finding is no longer available.');
    }).catch(() => { if (live) setError('Could not read the evidence record.'); });
    return () => { live = false; };
  }, [open,id,again]);
  return <View style={s.row}>
    <TouchableOpacity style={styles.tap} accessibilityRole="button" accessibilityLabel={open ? 'Hide source evidence' : 'Read source evidence'}
      accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} testID="finding-evidence-toggle">
      <Text style={{ color: colors.primary }}>{open ? 'Hide source evidence' : 'Read source evidence'}</Text>
    </TouchableOpacity>
    {open && <View style={[s.card, { borderColor: colors.border }]}>
      {!!error && <ErrorState message={String(error)} retry={{ onPress: () => setAgain(n => n + 1) }} />}
      {!error && !finding && <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}>Reading evidence...</Text>}
      {!!finding && <>
        <Text selectable style={[s.note, { color: colors.text }]}>{finding.finding}</Text>
        <Text style={[s.small, { color: colors.textSecondary }]}>Stored status: {finding.status}. Updated: {finding.updatedAt ? finding.updatedAt.slice(0, 10) : 'unknown date'}</Text>
        {!finding.evidence.length && <EmptyState icon="file-text" title="No evidence attached" body="This finding has no source passage, so it cannot be marked verified." />}
        {finding.evidence.slice(0,20).map((e,i) => <View key={`${e.sourceHash}-${e.chunkId}-${i}`} style={[s.card,{borderColor:colors.border}]}>
          <Text style={[s.title,{color:colors.text}]}>{finding.documentTitle || e.sourceId}</Text>
          <Text selectable style={[s.small,{color:colors.textSecondary}]}>{e.locator || (e.page != null ? `Page ${e.page}` : 'No locator recorded')}</Text>
          <Text selectable style={[s.note,{color:colors.text}]}>{e.quote?.trim() || 'No quotation was saved for this citation.'}</Text>
        </View>)}
        {finding.evidence.length > 20 && <Text style={[s.small,{color:colors.textMuted}]}>Showing the first 20 recorded citations.</Text>}
      </>}
    </View>}
  </View>;
}
