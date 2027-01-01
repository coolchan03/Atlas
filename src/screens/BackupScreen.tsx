import React, { useState } from 'react';
import { Alert, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { lockedChatsNotOpen, exportBackup, importBackup, checkBackup } from '../atlasTools/backup';
import { exportProject, exportableProjects, importProject } from '../atlasTools/projectExport';
import { lastBackupText, useBackupReminder } from '../atlasTools/backupReminder';
import { NearbySyncSettings } from '../components/settings/NearbySyncSettings';
import { ExchangeFileSection } from '../components/settings/ExchangeFileSection';
import {ScopedBackupSection} from '../components/settings/ScopedBackupSection';
import { AutomaticBackupSection } from '../components/settings/AutomaticBackupSection';
import { BackupStatusCard } from '../components/BackupStatusCard';
import { HistoryImportSection } from '../components/settings/HistoryImportSection';
import { ToolImportSection } from '../components/settings/ToolImportSection';
import { ChatFileImportSection } from '../components/settings/ChatFileImportSection';
import { CompactLongChatsSection } from '../components/settings/CompactLongChatsSection';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING , FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';
import { whatToTry } from '../utils/whatToTry';
import { getSlot, SLOTS } from '../bootstrap/slotRegistry';
import { scrim } from '../design/hues';
import { ConnectButton } from '../connect/ConnectButton';

export const BackupScreen: React.FC = () => {
  const ClonedVoices = getSlot(SLOTS.settingsClonedVoices);
  const { twoPane } = useLayoutClass();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const lastBackupAt = useBackupReminder((s) => s.lastBackupAt);
  const [backupPasswordAction, setBackupPasswordAction] = useState<'export' | 'import' | 'check' | 'exportProject' | 'importProject' | null>(null);
  const [pickingProject, setPickingProject] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);

  const runProjectBackup = async () => {
    if (backupPasswordAction === 'exportProject' && projectId) {
      const name = await exportProject(projectId, backupPassword);
      if (name) Alert.alert('Project saved', `Saved as ${name}. Restore it on any phone from Backup & sync, under Restore one project.`);
      setProjectId(null);
    } else {
      const r = await importProject(backupPassword);
      if (r) Alert.alert('Project restored', `${r.name}: ${r.chats} chat${r.chats === 1 ? '' : 's'} and ${r.documents} document${r.documents === 1 ? '' : 's'} added. Nothing else on this phone changed.`);
    }
    setBackupPassword(''); setBackupPasswordAction(null);
  };

  const runEncryptedBackup = async () => {
    if (backupPassword.length < 12) { Alert.alert('Password too short', 'Use at least 12 characters. A forgotten password cannot be recovered.'); return; }
    setBackupBusy(true);
    try {
      if (backupPasswordAction === 'check') {
        const report = await checkBackup(backupPassword);
        if (report) Alert.alert('Backup checked', report);
        setBackupPassword(''); setBackupPasswordAction(null);
        return;
      }
      if (backupPasswordAction === 'exportProject' || backupPasswordAction === 'importProject') {
        await runProjectBackup();
        return;
      }
      const result = backupPasswordAction === 'export'
        ? await exportBackup(backupPassword) : await importBackup(backupPassword);
      const skipped = backupPasswordAction === 'export' ? lockedChatsNotOpen() : 0;
      if (result) Alert.alert(
        backupPasswordAction === 'export' ? 'Encrypted backup saved' : 'Encrypted backup restored',
        String(result) + (skipped ? `\n\n${skipped} PIN-locked chat${skipped === 1 ? ' was' : 's were'} saved as locked ciphertext that only opens on this phone. To move ${skipped === 1 ? 'it' : 'them'} to a new phone, open ${skipped === 1 ? 'it' : 'them'} with ${skipped === 1 ? 'its' : 'their'} PIN, then back up again.` : ''),
      );
      setBackupPassword('');
      setBackupPasswordAction(null);
    } catch (e: any) { Alert.alert('Encrypted backup failed', whatToTry(e)); }
    finally { setBackupBusy(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton} hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{'Backup & sync'}</Text>
        <View style={styles.backButton} />
        <ConnectButton />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <BackupStatusCard onManualBackup={() => { setBackupPassword(''); setBackupPasswordAction('export'); }} />
        <View style={styles.navSection}>
          <TouchableOpacity style={styles.navItem} accessibilityRole="button" onPress={() => {
            Alert.alert('Unencrypted backup', 'This is a readable JSON file of projects and settings only. Project documents and chats are not included; use Encrypted backup to preserve project documents and ordinary chats. Never store plain backups in a shared location.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Export anyway', onPress: async () => {
                try {
                  const name = await exportBackup();
                  if (name) Alert.alert('Backup saved', `Saved as ${name}. Keep a copy somewhere else too (PC, cloud, SD card). Plain JSON backups do not include project documents, private chats or models. Use Encrypted backup for project files.`);
                } catch (e: any) {
                  if (!/cancel/i.test(whatToTry(e))) Alert.alert('Backup failed', whatToTry(e));
                }
              } },
            ]);
          }} accessibilityLabel={"Back up"} >
            <View style={styles.navItemIcon}><Icon name="save" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Back up</Text>
              <Text style={styles.navItemDesc}>{lastBackupText(lastBackupAt)}. Agents, lessons, projects and settings (encrypted chats excluded)</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} accessibilityRole="button" onPress={() => { setBackupPassword(''); setBackupPasswordAction('export'); }} accessibilityLabel={"Encrypted backup (chats + project files)"} >
            <View style={styles.navItemIcon}><Icon name="lock" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Encrypted backup (chats + project files)</Text>
              <Text style={styles.navItemDesc}>Keeps PIN-locked chats locked; excludes protected projects and model files</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} accessibilityRole="button" onPress={() => { setBackupPassword(''); setBackupPasswordAction('import'); }} accessibilityLabel={"Restore encrypted backup"} >
            <View style={styles.navItemIcon}><Icon name="unlock" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Restore encrypted backup</Text>
              <Text style={styles.navItemDesc}>Enter password and choose an .atlasbackup file</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} accessibilityRole="button" testID="backup-project-export" onPress={() => {
            if (!exportableProjects().length) { Alert.alert('No project to back up', 'Create a project first. PIN-protected projects are only in the full encrypted backup.'); return; }
            setPickingProject(true);
          }} accessibilityLabel={"Back up one project"} >
            <View style={styles.navItemIcon}><Icon name="folder" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Back up one project</Text>
              <Text style={styles.navItemDesc}>Its settings, chats and documents in one password-protected file</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} accessibilityRole="button" testID="backup-project-import" onPress={() => { setBackupPassword(''); setBackupPasswordAction('importProject'); }} accessibilityLabel={"Restore one project"} >
            <View style={styles.navItemIcon}><Icon name="folder-plus" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Restore one project</Text>
              <Text style={styles.navItemDesc}>Adds a project file to this phone; nothing else changes</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} accessibilityRole="button" testID="backup-check" onPress={() => {
            Alert.alert('Check a backup file', 'Say what is inside a backup without restoring it, so you know it works before you need it.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Encrypted file', onPress: () => { setBackupPassword(''); setBackupPasswordAction('check'); } },
              { text: 'Plain file', onPress: async () => {
                try { const report = await checkBackup(); if (report) Alert.alert('Backup checked', report); }
                catch (e: any) { if (!/cancel/i.test(whatToTry(e))) Alert.alert('Could not check it', whatToTry(e)); }
              } },
            ]);
          }} accessibilityLabel={"Check a backup file"} >
            <View style={styles.navItemIcon}><Icon name="check-circle" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Check a backup file</Text>
              <Text style={styles.navItemDesc}>See what is inside, without restoring anything</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.navItem, styles.navItemLast]} accessibilityRole="button" onPress={() => {
            Alert.alert('Restore backup?', 'This replaces your current agents, projects, chats and settings with the ones in the backup file.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Choose file', onPress: async () => {
                try {
                  const n = await importBackup();
                  if (n) Alert.alert('Restored', `${n} items restored. Close the app completely and open it again to finish.`);
                } catch (e: any) {
                  if (!/cancel/i.test(whatToTry(e))) Alert.alert('Restore failed', whatToTry(e));
                }
              } },
            ]);
          }} accessibilityLabel={"Restore"} >
            <View style={styles.navItemIcon}><Icon name="upload" size={16} color={colors.textSecondary} /></View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Restore</Text>
              <Text style={styles.navItemDesc}>Load a backup file (from this or another device)</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {twoPane ? (
          <View style={styles.twoPane} testID="backup-two-pane">
            <View style={styles.paneHalf}>
              <AutomaticBackupSection/>
              <ScopedBackupSection/>
              <HistoryImportSection />
              <ToolImportSection />
              <ChatFileImportSection/>
            </View>
            <View style={styles.paneHalf}>
              <CompactLongChatsSection/>
              <NearbySyncSettings />
              <ExchangeFileSection />
              {ClonedVoices && <ClonedVoices />}
            </View>
          </View>
        ) : (
          <>
            <AutomaticBackupSection/>
            <ScopedBackupSection/>
            <HistoryImportSection/>
            <ToolImportSection />
            <ChatFileImportSection/>
            <CompactLongChatsSection/>
            <NearbySyncSettings />
            <ExchangeFileSection />
            {ClonedVoices && <ClonedVoices />}
          </>
        )}
      </ScrollView>

      <Modal visible={pickingProject} transparent animationType="fade" onRequestClose={() => setPickingProject(false)}>
        <View style={styles.backupBackdrop}>
          <View style={styles.backupSheet} accessibilityViewIsModal>
            <Text style={styles.backupTitle} accessibilityRole="header">Which project?</Text>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.projectList}>
              {exportableProjects().map((p) => (
                <TouchableOpacity key={p.id} style={styles.navItem} accessibilityRole="button" accessibilityLabel={`Back up ${p.name}`}
                  onPress={() => { setPickingProject(false); setProjectId(p.id); setBackupPassword(''); setBackupPasswordAction('exportProject'); }}>
                  <View style={styles.navItemContent}><Text style={styles.navItemTitle}>{p.name}</Text></View>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity onPress={() => setPickingProject(false)} accessibilityRole="button" accessibilityLabel="Cancel" style={styles.modalButton}><Text style={{ color: colors.text }}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={backupPasswordAction !== null} transparent animationType="fade" onRequestClose={() => { if (!backupBusy) { setBackupPasswordAction(null); setBackupPassword(''); } }}>
        <View style={styles.backupBackdrop}>
          <View style={styles.backupSheet} accessibilityViewIsModal>
            <Text style={styles.backupTitle} accessibilityRole="header">{backupPasswordAction === 'export' || backupPasswordAction === 'exportProject' ? 'Protect your backup' : backupPasswordAction === 'check' ? 'Password to check the backup' : 'Unlock encrypted backup'}</Text>
            <Text style={{ color: colors.textSecondary }}>Use a password of at least 12 characters and keep it safe. Encrypted backups include chats (PIN-locked chats stay locked), project knowledge-base files and searchable text (up to 25 MB of project files), agents and settings. Protected projects are included only if they are unlocked when you back up: they stay sealed with their own PIN and open on a new phone with that PIN. Locked protected projects and downloaded models are not included. Restoring never deletes a protected project or locked chat that is only on this phone.</Text>
            <TextInput placeholder="Backup password" placeholderTextColor={colors.textMuted} secureTextEntry value={backupPassword} onChangeText={setBackupPassword} autoCapitalize="none" autoCorrect={false} returnKeyType="done" style={styles.backupInput} accessibilityLabel="Backup password" />
            <View style={styles.backupActions}>
              <TouchableOpacity disabled={backupBusy} onPress={() => { setBackupPassword(''); setBackupPasswordAction(null); }} accessibilityRole="button" accessibilityLabel="Cancel" accessibilityState={{ disabled: backupBusy }} style={styles.modalButton}>
                <Text style={{ color: colors.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={backupBusy} onPress={runEncryptedBackup} accessibilityRole="button" accessibilityLabel={backupBusy ? 'Working' : 'Continue'} accessibilityState={{ busy: backupBusy, disabled: backupBusy }} style={styles.modalButton}>
                <Text style={styles.backupContinueLabel}>{backupBusy ? 'Working…' : 'Continue'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, minHeight: 60,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface,
  },
  backButton: { width: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  headerTitle: { ...TYPOGRAPHY.h2, color: colors.text },
  content: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg, paddingBottom: SPACING.xxl },
  navSection: { backgroundColor: colors.surface, borderRadius: 8, marginBottom: SPACING.lg, overflow: 'hidden' as const },
  navItem: { flexDirection: 'row' as const, alignItems: 'center' as const, padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  navItemLast: { borderBottomWidth: 0 },
  navItemIcon: { width: 28, height: 28, borderRadius: 6, alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: SPACING.md },
  navItemContent: { flex: 1 },
  navItemTitle: { ...TYPOGRAPHY.body, color: colors.text },
  navItemDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xxs },
  backupBackdrop: { flex: 1, justifyContent: 'center' as const, padding: SPACING.xl, backgroundColor: scrim(0.55) },
  backupSheet: { backgroundColor: colors.surface, borderRadius: 14, padding: SPACING.lg + SPACING.xs, gap: SPACING.md + SPACING.xxs },
  projectList: { maxHeight: 320 },
  backupTitle: { color: colors.text, fontSize: FONT_SIZE.title, fontWeight: '400' as const },
  backupInput: { color: colors.text, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, minHeight: SIZES.touchTarget },
  backupActions: { flexDirection: 'row' as const, justifyContent: 'flex-end' as const, alignItems: 'center' as const, gap: SPACING.md },
  modalButton: { minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, paddingHorizontal: SPACING.sm, alignItems: 'center' as const, justifyContent: 'center' as const },
  backupContinueLabel: { color: colors.primary, fontWeight: '400' as const },
  twoPane: { flexDirection: 'row' as const, gap: SPACING.lg },
  paneHalf: { flex: 1 },
});
