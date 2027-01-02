import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { Button } from '../Button';
import { CopyButton } from '../CopyButton';
import { SharedSpaceService } from '../../collaboration/sharedSpaceService';
import { can, allowedActions, SPACE_ROLES, isSpaceRole } from '../../collaboration/permissions';
import type { SharedSpace, SpaceAction, SpaceComment, SpaceMember, SpaceRole } from '../../collaboration/types';
import type { AdminPolicy } from '../../admin/types';
import { normalizeAdminPolicy, EMPTY_ADMIN_POLICY, evaluatePolicy } from '../../admin/policy';
import { policyStatusLines } from '../../collaboration/trust';
import { buildAdminAuditExport } from '../../admin/auditExport';

type Colors = ReturnType<typeof useTheme>['colors'];

function memberDisplay(member: SpaceMember): string {
  const who = member.displayName ? `${member.displayName} (${member.userId})` : member.userId;
  return `${who} — ${member.role}`;
}

function policyInviteAllowed(policy: AdminPolicy, role: SpaceRole): boolean {
  return evaluatePolicy(policy, { kind: 'invite', invitedRole: role }).allowed;
}

function roleCan(role: SpaceRole | null, action: SpaceAction): boolean {
  return role !== null && can(role, action);
}

function pickActiveSpace(spaces: SharedSpace[], activeId: string | null): SharedSpace | null {
  return spaces.find((space) => space.id === activeId) ?? spaces[0] ?? null;
}

function RoleLegend({ colors }: { colors: Colors }) {
  return (
    <View style={[styles.section, { borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Roles and permissions</Text>
      <Text testID="shared-space-roles" style={[styles.note, { color: colors.textSecondary }]}>
        {SPACE_ROLES.map((role) => `${role}: ${allowedActions(role).join(', ')}`).join('\n')}
      </Text>
    </View>
  );
}

function MembersList({ members, canManage, onChangeRole, colors }: {
  members: SpaceMember[]; canManage: boolean; onChangeRole: (userId: string, role: SpaceRole) => void; colors: Colors;
}) {
  const cycle: SpaceRole[] = ['viewer', 'commenter', 'editor', 'admin'];
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Members</Text>
      {members.map((member) => {
        const index = cycle.indexOf(member.role);
        const next = cycle[(index + 1) % cycle.length];
        return (
          <View key={member.userId} style={styles.row}>
            <Text testID={`shared-space-member-${member.userId}`} style={[styles.body, { color: colors.text }]}>
              {memberDisplay(member)}
            </Text>
            <Button title="Change role" size="small" variant="outline" disabled={!canManage || member.role === 'owner'}
              onPress={() => onChangeRole(member.userId, next)} testID={`shared-space-change-role-${member.userId}`} />
          </View>
        );
      })}
    </View>
  );
}

function threadGroups(comments: SpaceComment[]) {
  const map = new Map<string, SpaceComment[]>();
  for (const comment of comments) map.set(comment.threadId, [...(map.get(comment.threadId) ?? []), comment]);
  return [...map.entries()].map(([threadId, items]) => ({
    threadId, items, resolved: items.every((item) => item.resolved === true),
  }));
}

function CommentsList({ comments, canComment, canResolve, draft, onDraft, onAdd, onResolve, colors }: {
  comments: SpaceComment[]; canComment: boolean; canResolve: boolean; draft: string; onDraft: (value: string) => void;
  onAdd: () => void; onResolve: (threadId: string, resolved: boolean) => void; colors: Colors;
}) {
  const threads = threadGroups(comments);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Comments</Text>
      {threads.length === 0 ? <Text style={[styles.note, { color: colors.textSecondary }]}>No comments yet.</Text> : null}
      {threads.map((thread) => (
        <View key={thread.threadId} style={[styles.commentThread, { borderColor: colors.border }]}>
          {thread.items.map((comment) => (
            <Text key={comment.id} testID={`shared-space-comment-${comment.id}`} style={[styles.body, { color: colors.text }]}>
              {`${comment.authorId}: ${comment.body}${comment.resolved ? ' (resolved)' : ''}`}
            </Text>
          ))}
          <Button title={thread.resolved ? 'Reopen thread' : 'Resolve thread'} size="small" variant="outline"
            disabled={!canResolve} onPress={() => onResolve(thread.threadId, !thread.resolved)} testID={`shared-space-resolve-${thread.threadId}`} />
        </View>
      ))}
      <TextInput value={draft} onChangeText={onDraft} editable={canComment} placeholder="Add a comment"
        placeholderTextColor={colors.textMuted} accessibilityLabel="Comment text" multiline
        style={[styles.input, { borderColor: colors.border, color: colors.text }]} testID="shared-space-comment-input" />
      <Button title="Add comment" size="small" disabled={!canComment || !draft.trim()} onPress={onAdd} testID="shared-space-add-comment" />
    </View>
  );
}

function ActivityList({ activity, colors }: { activity: { id: string; actorId: string; action: string; at: number; details: string }[]; colors: Colors }) {
  const recent = [...activity].slice(-20).reverse();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Activity log</Text>
      <Text testID="shared-space-activity" style={[styles.note, { color: colors.textSecondary }]}>
        {recent.length ? recent.map((entry) => `${new Date(entry.at).toISOString()} ${entry.actorId} ${entry.action}: ${entry.details}`).join('\n') : 'No activity yet.'}
      </Text>
    </View>
  );
}

export interface SharedSpacePanelProps {
  service?: SharedSpaceService;
  actorId?: string;
  policy?: AdminPolicy;
}

/** Local-first shared spaces panel. Roles are enforced by the service; errors are shown inline. */
export function SharedSpacePanel({ service: provided, actorId = 'local-owner', policy: policyInput = EMPTY_ADMIN_POLICY }: SharedSpacePanelProps) {
  const { colors } = useTheme();
  const [service] = useState(() => provided ?? new SharedSpaceService());
  const [state, setState] = useState(() => service.snapshot());
  const [activeId, setActiveId] = useState<string | null>(state.spaces[0]?.id ?? null);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState('');
  const [tokenNotice, setTokenNotice] = useState<{ spaceId: string; role: SpaceRole; token: string; expiresAt: number } | null>(null);
  const [error, setError] = useState('');
  const policy = normalizeAdminPolicy(policyInput);
  const active = pickActiveSpace(state.spaces, activeId);
  const activeMembers = active ? state.members.filter((member) => member.spaceId === active.id) : [];
  const activeComments = active ? state.comments.filter((comment) => comment.spaceId === active.id) : [];
  const actorRole = active ? activeMembers.find((member) => member.userId === actorId)?.role ?? null : null;
  const canDo = (action: SpaceAction) => roleCan(actorRole, action);
  const refresh = () => setState(service.snapshot());
  const guard = (fn: () => void) => {
    try { setError(''); fn(); refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const createSpace = () => guard(() => {
    const space = service.createSpace({ name, createdBy: actorId });
    setActiveId(space.id);
    setName('');
  });
  const inviteAllowed = (role: SpaceRole) => policyInviteAllowed(policy, role);
  const inviteRole = (role: SpaceRole) => guard(() => {
    if (!active) return;
    const decision = evaluatePolicy(policy, { kind: 'invite', invitedRole: role });
    if (!decision.allowed) throw new Error(decision.reason);
    const created = service.createInvitation(actorId, active.id, role);
    setTokenNotice({ spaceId: active.id, role, token: created.token, expiresAt: created.invitation.expiresAt });
  });
  const addComment = () => guard(() => {
    if (!active) return;
    service.addComment(actorId, active.id, { body: draft });
    setDraft('');
  });
  const changeRole = (userId: string, role: SpaceRole) => guard(() => {
    if (active && isSpaceRole(role)) service.setMemberRole(actorId, active.id, { userId, role });
  });
  const resolveThread = (threadId: string, resolved: boolean) => guard(() => {
    if (active) service.resolveThread(actorId, active.id, { threadId, resolved });
  });
  const auditText = buildAdminAuditExport(state.activity, policy);
  let exportText = '';
  try { exportText = active && canDo('export') ? JSON.stringify(service.exportSnapshot(actorId, active.id), null, 2) : ''; } catch { exportText = ''; }
  return (
    <View testID="shared-space-panel" style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Shared spaces</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Local-first spaces with roles, invitations, comments, redacted activity and optional sync snapshots.</Text>
      <Text testID="shared-space-policy-status" style={[styles.note, { color: colors.textSecondary }]}>{policyStatusLines(policy).join('\n')}</Text>
      <RoleLegend colors={colors} />
      {!!error && <Text testID="shared-space-error" accessibilityRole="alert" style={[styles.note, { color: colors.error }]}>{error}</Text>}
      <View style={styles.row}>
        <TextInput value={name} onChangeText={setName} placeholder="New space name" placeholderTextColor={colors.textMuted}
          accessibilityLabel="New space name" style={[styles.input, styles.grow, { borderColor: colors.border, color: colors.text }]} testID="shared-space-name-input" />
        <Button title="Create space" size="small" onPress={createSpace} testID="shared-space-create" />
      </View>
      {state.spaces.length === 0 ? (
        <Text testID="shared-space-empty" style={[styles.note, { color: colors.textSecondary }]}>No shared spaces yet. Create one to start a local team space.</Text>
      ) : (
        <View style={styles.tabs}>
          {state.spaces.map((space: SharedSpace) => (
            <Pressable key={space.id} testID={`shared-space-tab-${space.id}`} accessibilityRole="button" accessibilityLabel={`Open ${space.name}`}
              accessibilityState={{ selected: active?.id === space.id }} onPress={() => { setActiveId(space.id); setTokenNotice(null); }}
              style={[styles.tab, { borderColor: active?.id === space.id ? colors.primary : colors.border }]}>
              <Text style={{ color: colors.text }}>{space.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {active ? (
        <View testID="shared-space-active">
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{active.name}</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            {`Your role: ${actorRole ?? 'not a member'} · Export allowed: ${canDo('export') ? 'yes' : 'no'} · Invite allowed: ${canDo('invite') ? 'yes' : 'no'}`}
          </Text>
          <View style={styles.row}>
            <Button title="Invite editor" size="small" variant="outline" disabled={!canDo('invite') || !inviteAllowed('editor')} onPress={() => inviteRole('editor')} testID="shared-space-invite-editor" />
            <Button title="Invite viewer" size="small" variant="outline" disabled={!canDo('invite') || !inviteAllowed('viewer')} onPress={() => inviteRole('viewer')} testID="shared-space-invite-viewer" />
          </View>
          {tokenNotice?.spaceId === active.id ? (
            <Text testID="shared-space-invite-token" accessibilityRole="alert" style={[styles.note, { color: colors.text }]}>
              {`Invitation token (${tokenNotice.role}, shown once): ${tokenNotice.token}\nExpires: ${new Date(tokenNotice.expiresAt).toISOString()}`}
            </Text>
          ) : null}
          <MembersList members={activeMembers} canManage={canDo('manageMembers')} onChangeRole={changeRole} colors={colors} />
          <CommentsList comments={activeComments} canComment={canDo('comment')} canResolve={canDo('resolveComment')}
            draft={draft} onDraft={setDraft} onAdd={addComment} onResolve={resolveThread} colors={colors} />
          <ActivityList activity={state.activity.filter((entry) => entry.spaceId === active.id)} colors={colors} />
          <CopyButton text={auditText} label="Copy audit export" testID="shared-space-audit-copy" />
          <Text testID="shared-space-export-status" style={[styles.note, { color: colors.textSecondary }]}>
            {canDo('export') ? 'Sync export is ready to copy. Invitations and tokens are not included.' : 'Your role cannot export this space.'}
          </Text>
          <CopyButton text={exportText} label="Copy sync export" testID="shared-space-export-copy" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.md },
  title: { ...TYPOGRAPHY.h2 },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  section: { gap: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
  body: { ...TYPOGRAPHY.body },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  grow: { flex: 1, minWidth: 160 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: SIZES.touchTarget },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tab: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  commentThread: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
});
