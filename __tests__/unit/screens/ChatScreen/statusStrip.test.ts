import { liveStageText, selectChatStage } from '../../../../src/screens/ChatScreen/statusStrip';

describe('selectChatStage (CHAT-02 compact status)', () => {
  it('returns null when nothing is running', () => {
    expect(selectChatStage({})).toBeNull();
  });

  it('shows the real stage and hides Pause when it does not apply', () => {
    expect(selectChatStage({ modelLoading: true, modelName: 'Qwen 3B' })).toEqual({
      key: 'loading-model', label: 'Loading model', detail: 'Qwen 3B', canPause: false,
    });
    expect(selectChatStage({ classifying: true })).toEqual({ key: 'classifying', label: 'Reading your message', canPause: false });
    expect(selectChatStage({ imageGenerating: true, imageStatus: 'Enhancing prompt with AI…' })).toEqual({
      key: 'image', label: 'Making image', detail: 'Enhancing prompt with AI…', canPause: false,
    });
    expect(selectChatStage({ researchStatus: 'Reading 3 pages' })).toEqual({ key: 'research', label: 'Reading 3 pages', canPause: false });
    expect(selectChatStage({ compacting: true })).toEqual({ key: 'compacting', label: 'Compacting chat', canPause: false });
  });

  it('shows Thinking, Preparing reply and Generating for a reply, with Pause available', () => {
    expect(selectChatStage({ generating: true, thinking: true })).toEqual({ key: 'thinking', label: 'Thinking', canPause: true });
    expect(selectChatStage({ generating: true, streaming: true, streamingChars: 0 })).toEqual({ key: 'preparing', label: 'Preparing reply', canPause: true });
    expect(selectChatStage({ generating: true, streaming: true, streamingChars: 12 })).toEqual({ key: 'generating', label: 'Generating', canPause: true });
  });

  it('shows Paused with Resume whenever the reply is paused, before other stages', () => {
    const stage = selectChatStage({ paused: true, generating: true, streaming: true, streamingChars: 40 });
    expect(stage).toEqual({ key: 'paused', label: 'Paused', detail: 'Tap Resume to continue the reply.', canPause: true });
  });

  it('uses real live-run steps and phases, never a made-up percentage', () => {
    expect(selectChatStage({ liveRunning: true, liveStepText: 'Reading 2 of 5 files' })).toEqual({
      key: 'live', label: 'Reading 2 of 5 files', detail: undefined, canPause: false,
    });
    expect(selectChatStage({ liveRunning: true, livePhase: 'Writing', liveDetail: 'Writing · 1,240 characters' })).toEqual({
      key: 'live', label: 'Writing', detail: 'Writing · 1,240 characters', canPause: false,
    });
    expect(selectChatStage({ liveRunning: true, livePhase: 'Reading your message' })?.label).toBe('Reading your message');
    expect(selectChatStage({ liveRunning: true })).toBeNull();
    expect(selectChatStage({ imageGenerating: true, imageStatus: '50%' })?.label).toBe('Making image');
  });

  it('shows a real long-run activity line when the chat is otherwise idle', () => {
    expect(selectChatStage({ longRunActivity: 'Long run · 2 of 5 documents' })).toEqual({
      key: 'long-run', label: 'Long run · 2 of 5 documents', canPause: false,
    });
  });
});

describe('liveStageText', () => {
  it('prefers a nested running step (the concrete action), then a top-level step, then the run phase', () => {
    const run = {
      phase: 'Reading your message',
      detail: 'run detail',
      steps: [
        { outcome: 'ok', text: 'Old step' },
        { outcome: 'running', text: 'Reading 2 of 5 files', detail: 'file 2', parent: 'coding' },
        { outcome: 'running', text: 'Tool step' },
      ],
    };
    expect(liveStageText(run)).toEqual({
      liveRunning: true,
      livePhase: 'Reading your message',
      liveDetail: 'run detail',
      liveStepText: 'Reading 2 of 5 files',
      liveStepDetail: 'file 2',
    });
    const onlyTop = { ...run, steps: [{ outcome: 'running', text: 'Tool step' }] };
    expect(liveStageText(onlyTop).liveStepText).toBe('Tool step');
    expect(liveStageText(onlyTop).liveStepDetail).toBeUndefined();
  });

  it('reports no live run when the run ended or is missing', () => {
    expect(liveStageText(undefined)).toEqual({ liveRunning: false });
    expect(liveStageText({ endedAt: 5, steps: [] })).toEqual({ liveRunning: false });
  });
});
