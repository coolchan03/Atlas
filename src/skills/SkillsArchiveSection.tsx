/** Archive, restore, export and retention controls for Skills (audit A13). Overflow is archived, never deleted. */
import React, { useState } from 'react';
import { Alert, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { useTheme } from '../theme';
import { useSkills } from './skillsStore';
import { SKILL_RETENTION_LIMITS } from './skillsRetention';

type Colors = ReturnType<typeof useTheme>['colors'];

export const SkillsArchiveSection: React.FC<{ colors: Colors }> = ({ colors }) => {
  const { skills, archived, retention, lastArchiveNotice, restore, deleteArchived, clearArchive, setRetention, exportData, importData, dismissArchiveNotice } = useSkills();
  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const limitText = limitDraft ?? String(retention.maxActive);
  const [showArchive, setShowArchive] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importNotice, setImportNotice] = useState('');

  const applyLimit = () => {
    const value = Number(limitText.trim());
    if (!Number.isInteger(value) || value < SKILL_RETENTION_LIMITS.min || value > SKILL_RETENTION_LIMITS.max) {
      Alert.alert('Enter a whole number', `The active limit must be a whole number from ${SKILL_RETENTION_LIMITS.min} to ${SKILL_RETENTION_LIMITS.max}. Extra skills move to Archive; none are deleted.`);
      return;
    }
    setRetention({ maxActive: value });
    setLimitDraft(null);
    Alert.alert('Limit saved', 'If the active list is over the new limit, the oldest skills move to Archive. Nothing is deleted.');
  };
  const exportAll = () => {
    void Share.share({ title: 'Atlantis skills export', message: exportData() }).catch((error) => {
      Alert.alert('Could not share the export', error instanceof Error ? error.message : String(error));
    });
  };
  const applyImport = () => {
    const result = importData(importText);
    if (!result.ok) {
      setImportNotice(`Import failed: ${result.error || 'The text is not a valid skills export.'}`);
      return;
    }
    const skipped = result.skipped ? `, skipped ${result.skipped}` : '';
    setImportNotice(`Imported ${result.imported} skill${result.imported === 1 ? '' : 's'}${skipped}.`);
    setImportText('');
    setShowImport(false);
  };
  const confirmClear = () => Alert.alert('Delete all archived skills?', 'This deletes only the Archive. Installed skills stay.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete archive', style: 'destructive', onPress: clearArchive },
  ]);
  const confirmDelete = (name: string) => Alert.alert('Delete this archived skill?', `/${name}`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => deleteArchived(name) },
  ]);
  const onRestore = (name: string) => {
    const result = restore(name);
    if (!result.restored) Alert.alert('Could not restore', result.reason || 'The skill was not restored.');
  };
  const notice = lastArchiveNotice && lastArchiveNotice.moved.length
    ? `Moved ${lastArchiveNotice.moved.length} skill${lastArchiveNotice.moved.length === 1 ? '' : 's'} to Archive: ${lastArchiveNotice.moved.slice(0, 5).join(', ')}${lastArchiveNotice.moved.length > 5 ? ' and more' : ''}. Nothing was deleted.`
    : '';

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="skills-retention">
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Kept skills and Archive</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skills-retention-summary">
        {skills.length} installed, {archived.length} archived. Active limit: {retention.maxActive}. Overflow moves to Archive; nothing is deleted.
      </Text>
      {!!notice && (
        <View style={styles.notice}>
          <Text style={[styles.warn, styles.grow, { color: colors.text }]} testID="skills-archive-notice">{notice}</Text>
          <TouchableOpacity style={styles.tapRow} onPress={dismissArchiveNotice} accessibilityRole="button" testID="skills-archive-notice-dismiss">
            <Text style={[styles.linkText, { color: colors.primary }]}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={styles.row}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>Active limit</Text>
        <TextInput
          value={limitText} onChangeText={setLimitDraft} keyboardType="number-pad" testID="skills-retention-limit"
          accessibilityLabel="Active skill limit" style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        />
        <TouchableOpacity style={styles.button} onPress={applyLimit} accessibilityRole="button" testID="skills-retention-apply">
          <Text style={[styles.linkText, { color: colors.primary }]}>Apply</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.row}>
        <TouchableOpacity style={styles.button} onPress={exportAll} accessibilityRole="button" testID="skills-export">
          <Text style={[styles.linkText, { color: colors.primary }]}>Export all skills</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => setShowImport((open) => !open)} accessibilityRole="button"
          accessibilityState={{ expanded: showImport }} testID="skills-import-toggle">
          <Text style={[styles.linkText, { color: colors.primary }]}>{showImport ? 'Cancel import' : 'Import skills'}</Text>
        </TouchableOpacity>
        {archived.length > 0 && (
          <TouchableOpacity style={styles.button} onPress={confirmClear} accessibilityRole="button" testID="skills-archive-clear">
            <Text style={[styles.linkText, { color: colors.error }]}>Clear archive</Text>
          </TouchableOpacity>
        )}
        {archived.length > 0 && (
          <TouchableOpacity style={styles.button} onPress={() => setShowArchive((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded: showArchive }} testID="skills-archive-toggle">
            <Text style={[styles.linkText, { color: colors.primary }]}>{showArchive ? 'Hide archive' : `Show archive (${archived.length})`}</Text>
          </TouchableOpacity>
        )}
      </View>
      {showImport && (
        <View style={styles.importBox} testID="skills-import-box">
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Paste the JSON from "Export all skills". Existing skills with the same name are replaced; nothing is deleted.
          </Text>
          <TextInput value={importText} onChangeText={setImportText} multiline autoCapitalize="none"
            accessibilityLabel="Skills export JSON"
            placeholder="Paste skills export JSON here" placeholderTextColor={colors.textMuted}
            style={[styles.importInput, { color: colors.text, borderColor: colors.border }]} testID="skills-import-input" />
          <TouchableOpacity style={styles.button} onPress={applyImport} disabled={!importText.trim()} accessibilityRole="button"
            accessibilityState={{ disabled: !importText.trim() }} testID="skills-import-apply">
            <Text style={[styles.linkText, { color: colors.primary }]}>Import skills from JSON</Text>
          </TouchableOpacity>
        </View>
      )}
      {!!importNotice && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="skills-import-notice">{importNotice}</Text>}
      {showArchive && archived.slice().reverse().map((item) => (
        <View key={item.name} style={[styles.archivedRow, { borderTopColor: colors.border }]} testID={`skill-archived-${item.name}`}>
          <View style={styles.grow}>
            <Text style={[styles.name, { color: colors.text }]}>/{item.name}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>{item.description}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{item.archiveReason === 'retention' ? 'Moved by the active limit' : 'Archived by you'}.</Text>
          </View>
          <TouchableOpacity style={styles.tapRow} onPress={() => onRestore(item.name)} accessibilityRole="button" testID={`skill-restore-${item.name}`}>
            <Text style={[styles.linkText, { color: colors.primary }]}>Restore</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.tapRow} onPress={() => confirmDelete(item.name)} accessibilityRole="button" testID={`skill-delete-archived-${item.name}`}>
            <Text style={[styles.linkText, { color: colors.error }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  name: { ...TYPOGRAPHY.body, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
  warn: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  notice: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, minHeight: 48, minWidth: 80, fontSize: FONT_SIZE.compact },
  importBox: { gap: SPACING.xs, paddingTop: SPACING.xs },
  importInput: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, minHeight: 96, textAlignVertical: 'top', fontSize: FONT_SIZE.compact },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  tapRow: { minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  linkText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  grow: { flex: 1 },
  archivedRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderTopWidth: 1, paddingTop: SPACING.sm },
});
