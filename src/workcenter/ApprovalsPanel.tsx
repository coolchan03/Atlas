/** Transparent approvals, saved grants, an always-visible work permit with Stop, dry-run previews and one-click undo (audit H09, AG-021). */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useChatStore } from '../stores/chatStore';
import { useToolApprovalRequests } from '../services/tools/toolApprovalRequests';
import { useToolApprovals } from '../services/tools/toolApprovals';
import { useToolKillSwitch } from '../services/tools/killSwitch';
import { useWritableRoots, scopeForProject } from '../services/tools/writableRoots';
import { restoreFileCheckpoint, useFileCheckpoints } from '../services/checkpoints/fileCheckpoints';
import { describeSavedGrants, describeWorkPermit, explainPendingApproval, type SavedGrant } from './approvals';
import { currentTarget } from '../platform/featureSupport';

const EMPTY_ROOTS: string[] = [];
const EMPTY_RUN_GRANTS: Record<string, true> = {};

function revoke(grant: SavedGrant): void {
  const store = useToolApprovals.getState();
  if (grant.kind === 'always' && grant.tool) {
    useToolApprovals.setState((state) => ({ alwaysAllowed: state.alwaysAllowed.filter((tool) => tool !== grant.tool) }));
  } else if (grant.kind === 'chat' && grant.chatId && grant.tool) {
    store.revokeForChat(grant.chatId, grant.tool);
  } else if (grant.kind === 'run' && grant.chatId) {
    store.revokeRun(grant.chatId);
  }
}

function WritableRootsEditor({ scopeId }: { scopeId: string }) {
  const { colors } = useTheme();
  const storedRoots = useWritableRoots((state) => state.rootsByScope[scopeId]);
  const roots = storedRoots ?? EMPTY_ROOTS;
  const [draft, setDraft] = useState('');
  const add = () => {
    if (!draft.trim()) return;
    useWritableRoots.getState().addRoot(scopeId, draft);
    setDraft('');
  };
  return (
    <View style={styles.section} testID="writable-roots">
      <Text style={[styles.meta, { color: colors.text }]}>Writable roots for this project</Text>
      {roots.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="writable-roots-none">No explicit roots yet. Files stay in the workspace or chosen work folder.</Text>}
      {roots.map((root, index) => (
        <View key={root} style={styles.rowInline}>
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`writable-root-${index}`}>{root}</Text>
          <TouchableOpacity
            onPress={() => useWritableRoots.getState().removeRoot(scopeId, root)}
            accessibilityRole="button"
            accessibilityLabel={`Remove writable root ${root}`}
            testID={`writable-root-remove-${index}`}
            style={[styles.action, { borderColor: colors.border }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>Remove</Text>
          </TouchableOpacity>
        </View>
      ))}
      <View style={styles.rowInline}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="C:\\Projects\\Books"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          testID="writable-root-input"
          accessibilityLabel="Writable root folder"
        />
        <TouchableOpacity
          onPress={add}
          accessibilityRole="button"
          accessibilityLabel="Add writable root"
          testID="writable-root-add"
          style={[styles.action, { borderColor: colors.border }]}
        >
          <Text style={[styles.meta, { color: colors.primary }]}>Add root</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function UndoChanges({ projectId, conversationId }: { projectId?: string | null; conversationId?: string | null }) {
  const { colors } = useTheme();
  const entries = useFileCheckpoints((state) => state.entries);
  const [note, setNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const shown = entries
    .filter((entry) => (!projectId || !entry.projectId || entry.projectId === projectId))
    .filter((entry) => (!conversationId || !entry.conversationId || entry.conversationId === conversationId))
    .slice(0, 3);
  if (shown.length === 0) return null;
  const undo = async (id: string) => {
    setBusyId(id);
    setNote(null);
    try { setNote(await restoreFileCheckpoint(id)); }
    catch (error) { setNote(error instanceof Error ? error.message : 'The change could not be undone.'); }
    finally { setBusyId(null); }
  };
  return (
    <View style={styles.section} testID="document-undo">
      <Text style={[styles.meta, { color: colors.text }]}>Recent document changes</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Undo puts the file back and keeps a safety copy of the current text.</Text>
      {shown.map((entry) => (
        <View key={entry.id} style={styles.rowInline}>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{entry.path} · {entry.note}</Text>
          <TouchableOpacity
            onPress={() => { void undo(entry.id); }}
            disabled={busyId !== null}
            accessibilityRole="button"
            accessibilityLabel={`Undo change to ${entry.path}`}
            testID={`document-undo-${entry.id}`}
            style={[styles.action, { borderColor: colors.border }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>{busyId === entry.id ? 'Undoing…' : 'Undo'}</Text>
          </TouchableOpacity>
        </View>
      ))}
      {!!note && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="document-undo-note">{note}</Text>}
    </View>
  );
}

/** Always-visible work permit summary, Stop button, writable roots and one-click undo. Used in approvals and Agent lab. */
export const WorkPermitBar: React.FC = () => {
  const { colors } = useTheme();
  const conversationId = useChatStore((state) => state.activeConversationId);
  const conversation = useChatStore((state) => state.conversations.find((chat) => chat.id === conversationId));
  const projectId = conversation?.projectId ?? null;
  const scopeId = scopeForProject(projectId);
  const storedRoots = useWritableRoots((state) => state.rootsByScope[scopeId]);
  const roots = storedRoots ?? EMPTY_ROOTS;
  const allowedByChat = useToolApprovals((state) => state.allowedByChat);
  const alwaysAllowed = useToolApprovals((state) => state.alwaysAllowed);
  const runGranted = useToolApprovals((state) => state.runGranted) ?? EMPTY_RUN_GRANTS;
  const pending = useToolApprovalRequests((state) => state.pending);
  const engaged = useToolKillSwitch((state) => state.engaged);
  const summary = describeWorkPermit({
    allowedTools: (conversationId ? allowedByChat[conversationId] ?? [] : []),
    alwaysAllowed,
    runGranted: !!(conversationId && runGranted[conversationId]),
    pendingCount: pending.length,
    writableRoots: roots,
    killSwitchEngaged: engaged,
    platform: currentTarget(),
  });
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="work-permit-panel">
      <Text style={[styles.title, { color: colors.text }]}>Work permit</Text>
      {summary.lines.map((line) => <Text key={line} style={[styles.meta, { color: colors.textSecondary }]}>{line}</Text>)}
      <TouchableOpacity
        onPress={() => (engaged ? useToolKillSwitch.getState().release() : useToolKillSwitch.getState().engage())}
        accessibilityRole="button"
        accessibilityLabel={summary.stopLabel}
        accessibilityState={{ disabled: false }}
        testID={engaged ? 'work-permit-release' : 'work-permit-stop'}
        style={[styles.stop, { borderColor: colors.error ?? colors.primary }]}
      >
        <Text style={[styles.meta, { color: colors.error ?? colors.primary }]}>{summary.stopLabel}</Text>
      </TouchableOpacity>
      <WritableRootsEditor scopeId={scopeId} />
      <UndoChanges projectId={projectId} conversationId={conversationId} />
    </View>
  );
};

export const ApprovalsPanel: React.FC = () => {
  const { colors } = useTheme();
  const pending = useToolApprovalRequests((state) => state.pending);
  const allowedByChat = useToolApprovals((state) => state.allowedByChat);
  const alwaysAllowed = useToolApprovals((state) => state.alwaysAllowed);
  const runGranted = useToolApprovals((state) => state.runGranted);
  const conversations = useChatStore((state) => state.conversations);
  const titles = Object.fromEntries(conversations.map((chat) => [chat.id, chat.title || 'this chat']));
  const grants = describeSavedGrants({ allowedByChat, alwaysAllowed, runGranted }, titles);
  return (
    <>
      <WorkPermitBar />
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="approvals-panel">
      <Text style={[styles.title, { color: colors.text }]}>Approvals and saved permissions</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Every prompt explains the exact target, what it changes, what leaves this device and how long a yes lasts. Answer a waiting prompt in the panel that appears over the app.</Text>
      {pending.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="approvals-none">Nothing is waiting for approval.</Text>}
      {pending.map((request) => {
        const explained = explainPendingApproval(request);
        return (
          <View key={request.id} style={[styles.row, { borderColor: colors.border }]} testID={`pending-approval-${request.id}`}>
            <Text style={[styles.meta, { color: colors.text }]}>{request.tool} · {explained.riskLabel}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Target: {explained.resource}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{explained.sideEffect} {explained.dataTransmitted}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Scope: {explained.scope} Duration: {explained.duration}</Text>
            {!!request.dryRun && (
              <View style={[styles.row, { borderColor: colors.border }]} testID={`pending-dryrun-${request.id}`}>
                <Text style={[styles.meta, { color: colors.text }]}>Dry-run change preview</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{request.dryRun}</Text>
              </View>
            )}
          </View>
        );
      })}
      <Text style={[styles.subtitle, { color: colors.text }]}>Saved yes answers you can take back</Text>
      {grants.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="grants-none">No saved permissions. Each risky action asks every time.</Text>}
      {grants.map((grant) => (
        <View key={grant.id} style={[styles.row, { borderColor: colors.border }]} testID={`grant-${grant.id}`}>
          <Text style={[styles.meta, { color: colors.text }]}>{grant.label}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{grant.detail}</Text>
          <TouchableOpacity
            onPress={() => revoke(grant)}
            accessibilityRole="button"
            accessibilityLabel={`Revoke ${grant.label}`}
            testID={`grant-revoke-${grant.id}`}
            style={[styles.action, { borderColor: colors.border }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>Revoke</Text>
          </TouchableOpacity>
        </View>
      ))}
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  subtitle: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  rowInline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  section: { gap: SPACING.xs, paddingTop: SPACING.xs },
  input: { flex: 1, minWidth: 160, borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, minHeight: 48 },
  action: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 48, justifyContent: 'center', marginTop: SPACING.xs },
  stop: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 48, justifyContent: 'center' },
});
