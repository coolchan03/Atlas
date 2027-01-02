/**
 * Settings diagnostics panel: shows model engines, tool dependencies, storage, database integrity, memory, export
 * checks and recent failures, plus a redacted preview that can be copied. Every status comes from a real check or is
 * marked "Not checked".
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Clipboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { shareItem } from '../utils/shareItem';
import {
  diagnosticStatusLabel, formatDiagnosticsPreview, gatherDiagnosticsSnapshot, type DiagnosticsSnapshot,
} from './diagnosticsCenter';

export const DiagnosticsPanel: React.FC<{ gather?: () => Promise<DiagnosticsSnapshot> }> = ({ gather = gatherDiagnosticsSnapshot }) => {
  const { colors } = useTheme();
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState('');
  const [shared, setShared] = useState('');

  const run = useCallback(async () => {
    setRunning(true);
    setCopied('');
    setShared('');
    try {
      setSnapshot(await gather());
    } catch {
      setSnapshot(null);
    } finally {
      setRunning(false);
    }
  }, [gather]);

  useEffect(() => { void run(); }, [run]);

  const copy = () => {
    if (!snapshot) return;
    Clipboard.setString(formatDiagnosticsPreview(snapshot));
    setCopied('Diagnostic details copied (redacted).');
  };
  const share = async () => {
    if (!snapshot) return;
    setShared('');
    const opened = await shareItem({ title: 'Atlantis diagnostics', text: formatDiagnosticsPreview(snapshot) });
    setShared(opened ? 'Diagnostic summary opened in the share sheet (redacted).' : 'Could not open the share sheet.');
  };

  return (
    <View style={styles.wrap} testID="diagnostics-panel">
      <Text style={[styles.heading, { color: colors.text }]}>Diagnostics</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Checks model engines, tool dependencies, storage, database integrity, memory, export checks and recent failures. Copy details are redacted: no prompts, file contents, private paths or secrets.</Text>
      <Button title={running ? 'Checking…' : 'Run diagnostics'} onPress={() => { void run(); }} disabled={running} testID="diagnostics-run" />
      {running && !snapshot ? <ActivityIndicator color={colors.primary} /> : null}
      {snapshot ? (
        <>
          <Text style={[styles.note, { color: colors.textSecondary }]} testID="diagnostics-last-check">
            {`Last successful check: ${snapshot.lastSuccessfulCheck ?? 'not recorded yet'}`}
          </Text>
          {snapshot.sections.map((section) => (
            <Card key={section.id} style={styles.card} testID={`diagnostic-${section.id}`}>
              <Text style={[styles.title, { color: colors.text }]}>{`${section.label}: ${diagnosticStatusLabel(section.status)}`}</Text>
              <Text style={{ color: colors.textSecondary }}>{section.detail}</Text>
            </Card>
          ))}
          <Text style={[styles.preview, { color: colors.textSecondary, borderColor: colors.border }]} testID="diagnostics-preview">
            {formatDiagnosticsPreview(snapshot)}
          </Text>
          <View style={styles.actions}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Copy diagnostic details" onPress={copy} style={styles.copy} testID="diagnostics-copy">
              <Text style={{ color: colors.primary }}>Copy diagnostic details</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share diagnostic summary" onPress={() => { void share(); }} style={styles.copy} testID="diagnostics-share">
              <Text style={{ color: colors.primary }}>Share diagnostic summary</Text>
            </TouchableOpacity>
          </View>
          {copied ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="diagnostics-copied">{copied}</Text> : null}
          {shared ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="diagnostics-shared">{shared}</Text> : null}
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.h2, marginTop: SPACING.lg },
  note: { ...TYPOGRAPHY.bodySmall },
  card: { gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  copy: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
  preview: { ...TYPOGRAPHY.meta, borderWidth: 1, borderRadius: 8, padding: SPACING.md },
});
