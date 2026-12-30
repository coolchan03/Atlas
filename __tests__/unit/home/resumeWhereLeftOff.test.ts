import {
  buildResumeItems, canPreviewChat, RESUME_CARD_LIMIT,
  type ResumeConversation,
} from '../../../src/screens/HomeScreen/resumeWhereLeftOff';
import { aggregateWorkItems } from '../../../src/workcenter/aggregate';
import { makeJob } from '../../../src/execution/ledgerCore';
import type { WorkItem } from '../../../src/workcenter/types';
import type { ApplicationPacket } from '../../../src/jobs/assistant/applicationPacket';
import type { DownloadEntry } from '../../../src/utils/downloadStatus';
import type { GenerationCheckpoint } from '../../../src/services/generationCheckpoint';

const NOW = 2_000_000;

const workItem = (patch: Partial<WorkItem>): WorkItem => ({
  id: 'job-1', source: 'execution', title: 'A task', status: 'paused', statusLabel: 'Paused',
  updatedAt: NOW, actions: [], evidence: [],
  progress: {} as WorkItem['progress'], completion: {} as WorkItem['completion'],
  ...patch,
});

const packet = (patch: Partial<ApplicationPacket>): ApplicationPacket => ({
  jobId: 'j1', jobTitle: 'Cashier', company: 'Corner Shop', status: 'needs_answers',
  questions: [], pageQuestions: [], filledFields: [], createdAt: NOW, updatedAt: NOW - 1,
  ...patch,
});

const download = (patch: Partial<DownloadEntry>): DownloadEntry => ({
  modelKey: 'repo/model.gguf', downloadId: 'd1', modelId: 'repo/model', fileName: 'model.gguf',
  quantization: 'Q4_K_M', modelType: 'text', status: 'failed', bytesDownloaded: 0, totalBytes: 10,
  combinedTotalBytes: 10, progress: 0, createdAt: NOW - 5,
  ...patch,
});

const checkpoint = (chatId: string, updatedAt = NOW): GenerationCheckpoint => ({
  chatId, startedAt: updatedAt - 10, updatedAt, phase: 'inference', promptChars: 10, toolSteps: [],
});

const conversation = (patch: Partial<ResumeConversation> = {}): ResumeConversation => ({
  id: 'c1', title: 'Lease review', ...patch,
});

describe('buildResumeItems', () => {
  it('returns nothing when there is no unfinished work', () => {
    expect(buildResumeItems({})).toEqual([]);
    expect(buildResumeItems({
      workItems: [
        workItem({ id: 'job-run', status: 'running', statusLabel: 'Running', updatedAt: NOW }),
        workItem({ id: 'job-done', status: 'done', statusLabel: 'Done', updatedAt: NOW }),
        workItem({ id: 'job-stopped', status: 'stopped', statusLabel: 'Stopped', updatedAt: NOW }),
      ],
    })).toEqual([]);
    expect(RESUME_CARD_LIMIT).toBe(3);
  });

  it('picks paused, interrupted, failed, blocked and approval-waiting work with the right control', () => {
    const items = buildResumeItems({
      workItems: [
        workItem({ id: 'job-paused', status: 'paused', interrupted: true, updatedAt: NOW - 1, actions: [{ kind: 'resume', label: 'Resume' }] }),
        workItem({ id: 'job-retry', status: 'failed', statusLabel: 'Failed', updatedAt: NOW - 2, actions: [{ kind: 'retry', label: 'Retry' }] }),
        workItem({ id: 'job-approval', status: 'waiting_approval', statusLabel: 'Waiting for your approval', updatedAt: NOW - 3 }),
        workItem({ id: 'team-42', source: 'team', status: 'blocked', statusLabel: 'Blocked', title: 'Contract team: review', updatedAt: NOW - 4 }),
        workItem({ id: 'role-1', source: 'role', status: 'paused', updatedAt: NOW - 5, actions: [{ kind: 'resume', label: 'Resume' }, { kind: 'retry', label: 'Retry' }] }),
        workItem({ id: 'task-1', source: 'task', status: 'paused', title: 'Index files', updatedAt: NOW - 6, actions: [{ kind: 'retry', label: 'Retry' }] }),
      ],
    });

    expect(items.map((item) => item.id)).toEqual([
      'work-job-paused', 'work-role-1', 'work-task-1', 'work-job-retry', 'work-job-approval', 'work-team-42',
    ]);
    const paused = items[0];
    expect(paused.actionLabel).toBe('Resume');
    expect(paused.work?.kind).toBe('resume');
    expect(paused.meta).toBe('Agent job · Stopped when the app closed');

    const role = items[1];
    expect(role.actionLabel).toBe('Resume');
    const task = items[2];
    expect(task.actionLabel).toBe('Retry');
    expect(task.work?.kind).toBe('retry');

    const failed = items[3];
    expect(failed.actionLabel).toBe('Retry');
    expect(failed.tone).toBe('error');
    expect(failed.meta).toBe('Agent job · Failed');

    const approval = items[4];
    expect(approval.actionLabel).toBe('Open');
    expect(approval.open).toEqual({ screen: 'Approvals' });

    const team = items[5];
    expect(team.open).toEqual({ screen: 'TeamDetail', params: { teamId: '42' } });
  });

  it('uses real aggregated ledger jobs and leaves running and finished work out', () => {
    const jobs = [
      { ...makeJob({ id: 'run', kind: 'goal', title: 'Running job' }, NOW - 50), status: 'running' as const, updatedAt: NOW - 1 },
      { ...makeJob({ id: 'paused', kind: 'longrun', title: 'Summarise lease' }, NOW - 50), status: 'paused' as const, updatedAt: NOW - 2 },
      { ...makeJob({ id: 'failed', kind: 'goal', title: 'Send invoice' }, NOW - 50), status: 'failed' as const, updatedAt: NOW - 3 },
      { ...makeJob({ id: 'done', kind: 'longrun', title: 'Old result' }, NOW - 50), status: 'done' as const, updatedAt: NOW - 4 },
    ];
    const workItems = aggregateWorkItems({ jobs, now: NOW });
    const items = buildResumeItems({ workItems });
    expect(items.map((item) => item.id)).toEqual(['work-job-paused', 'work-job-failed']);
    expect(items[0]).toMatchObject({ title: 'Summarise lease', actionLabel: 'Resume' });
    expect(items[1]).toMatchObject({ title: 'Send invoice', actionLabel: 'Retry' });
  });

  it('orders by usefulness and then by newest update across every source', () => {
    const items = buildResumeItems({
      workItems: [workItem({ id: 'job-failed', status: 'failed', statusLabel: 'Failed', updatedAt: 100, actions: [{ kind: 'retry', label: 'Retry' }] })],
      checkpoint: checkpoint('c1', 500),
      conversations: [conversation({ id: 'c1', title: 'Lease review' })],
      downloads: { 'repo/model.gguf': download({ modelKey: 'repo/model.gguf' }) },
      packets: { j1: packet({ jobId: 'j1', status: 'needs_answers', questions: [{ key: 'q', label: 'City', question: 'City?', kind: 'page', required: true }] }) },
      queuedSends: [{ id: 'q1', conversationId: 'c1' }],
      overnight: { status: 'stopped', steps: [{ state: 'done' }, { state: 'waiting' }] },
    });

    expect(items.map((item) => item.id)).toEqual([
      'overnight-stopped', 'chat-c1', 'work-job-failed', 'download-repo/model.gguf', 'job-j1', 'send-c1',
    ]);
    expect(items[0]).toMatchObject({ title: 'Overnight plan stopped', actionLabel: 'Open', open: { screen: 'Schedule' } });
    expect(items[1]).toMatchObject({ title: 'Unfinished reply in Lease review', actionLabel: 'Open', open: { screen: 'Chat', params: { conversationId: 'c1' } } });
    expect(items[3]).toMatchObject({ title: 'Download failed: model.gguf', actionLabel: 'Open', open: { screen: 'DownloadManager' } });
    expect(items[4]).toMatchObject({ title: 'Application: Cashier at Corner Shop', meta: '1 question still needs answers', actionLabel: 'Continue', open: { screen: 'Jobs' } });
    expect(items[5]).toMatchObject({ title: 'Message waiting to send', meta: 'In Lease review. Open the chat to send it', actionLabel: 'Open' });
  });
});

describe('privacy on Home previews', () => {
  it('allows only ordinary chats that are not in a locked, hidden or unknown project', () => {
    const projects = [
      { id: 'open', course: 'general' },
      { id: 'locked', pinVerifier: 'v1' },
      { id: 'vault', protectedBlob: 'blob' },
      { id: 'course', course: 'language' },
    ];
    expect(canPreviewChat(conversation(), projects)).toBe(true);
    expect(canPreviewChat(conversation(), projects)).toBe(true);
    expect(canPreviewChat(conversation({ projectId: 'open' }), projects)).toBe(true);
    expect(canPreviewChat(conversation({ isPrivate: true }), projects)).toBe(false);
    expect(canPreviewChat(conversation({ pinVerifier: 'chat-pin' }), projects)).toBe(false);
    expect(canPreviewChat(conversation({ protectedBlob: 'chat-blob' }), projects)).toBe(false);
    expect(canPreviewChat(conversation({ projectId: 'locked' }), projects)).toBe(false);
    expect(canPreviewChat(conversation({ projectId: 'vault' }), projects)).toBe(false);
    expect(canPreviewChat(conversation({ projectId: 'course' }), projects)).toBe(false);
    expect(canPreviewChat(conversation({ projectId: 'missing' }), projects)).toBe(false);
  });

  it('never puts a private or locked chat title into an item', () => {
    const projects = [{ id: 'locked', pinVerifier: 'v1' }];
    const secret = 'Divorce settlement secrets';
    const items = buildResumeItems({
      conversations: [conversation({ id: 'c-private', title: secret, isPrivate: true })],
      checkpoint: checkpoint('c-private'),
      queuedSends: [{ id: 'q1', conversationId: 'c-private' }],
    });
    expect(items[0].title).toBe('Unfinished reply');
    expect(items[1].meta).toBe('Open the chat to send it');
    expect(JSON.stringify(items)).not.toContain(secret);

    const lockedItems = buildResumeItems({
      conversations: [conversation({ id: 'c-locked', title: secret, projectId: 'locked' })],
      projects,
      checkpoint: checkpoint('c-locked'),
    });
    expect(lockedItems[0].title).toBe('Unfinished reply');
    expect(JSON.stringify(lockedItems)).not.toContain(secret);
  });

  it('skips a checkpoint whose chat is gone', () => {
    expect(buildResumeItems({ checkpoint: checkpoint('gone'), conversations: [] })).toEqual([]);
  });
});

describe('other resume sources', () => {
  it('keeps only application packets that are not submitted', () => {
    const items = buildResumeItems({
      packets: {
        a: packet({ jobId: 'a', status: 'submitted', jobTitle: 'Submitted', updatedAt: 900 }),
        b: packet({ jobId: 'b', status: 'failed', jobTitle: 'Shop work', company: 'Corner Shop', updatedAt: 400 }),
        c: packet({ jobId: 'c', status: 'paused', jobTitle: 'Shop work', company: 'Corner Shop', updatedAt: 300 }),
        d: packet({ jobId: 'd', status: 'filled', jobTitle: 'Night shift', company: 'Night shift', updatedAt: 200 }),
      },
    });
    expect(items.map((item) => item.id)).toEqual(['job-b', 'job-c', 'job-d']);
    expect(items[0]).toMatchObject({ tone: 'error', meta: 'The last step failed. Open to try again' });
    expect(items[1].meta).toBe('Paused. Open to continue');
    expect(items[2]).toMatchObject({ title: 'Application: Night shift', meta: 'Filled in. Check it before you submit' });
  });

  it('shows only failed downloads and failed enabled scheduled tasks', () => {
    const items = buildResumeItems({
      downloads: {
        a: download({ modelKey: 'a', status: 'failed', fileName: 'vision.gguf', errorMessage: 'Network lost' }),
        b: download({ modelKey: 'b', status: 'completed', fileName: 'done.gguf' }),
        c: download({ modelKey: 'c', status: 'running', fileName: 'busy.gguf' }),
      },
      scheduledTasks: [
        { id: 's1', name: 'Morning brief', lastError: 'Model missing', enabled: true, lastTriedAt: 20 },
        { id: 's2', name: 'Old brief', lastError: 'Old error', enabled: false },
        { id: 's3', name: 'Fine task', enabled: true },
      ],
    });
    expect(items.map((item) => item.id)).toEqual(['download-a', 'schedule-s1']);
    expect(items[0]).toMatchObject({ title: 'Download failed: vision.gguf', meta: 'Download stopped: Network lost', open: { screen: 'DownloadManager' } });
    expect(items[1]).toMatchObject({ title: 'Scheduled task failed: Morning brief', open: { screen: 'Schedule' } });
  });

  it('handles overnight plans that stopped with steps left or finished with failures', () => {
    const stopped = buildResumeItems({ overnight: { status: 'stopped', steps: [{ state: 'done' }, { state: 'waiting' }, { state: 'failed' }] } });
    expect(stopped).toHaveLength(1);
    expect(stopped[0]).toMatchObject({ title: 'Overnight plan stopped', meta: '2 steps left. Open Schedule to continue' });

    const failed = buildResumeItems({ overnight: { status: 'done', steps: [{ state: 'done' }, { state: 'failed' }] } });
    expect(failed[0]).toMatchObject({ title: 'Overnight plan has failed steps', meta: '1 step failed. Open Schedule to review' });

    expect(buildResumeItems({ overnight: { status: 'running', steps: [{ state: 'waiting' }] } })).toEqual([]);
    expect(buildResumeItems({ overnight: { status: 'done', steps: [{ state: 'done' }] } })).toEqual([]);
  });
});
