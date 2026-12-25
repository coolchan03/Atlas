/**
 * Bug hunt: the memoized message row must re-render when "Save report to project" appears or disappears.
 */
import { messageRendererPropsEqual } from '../src/screens/ChatScreen/MessageRenderer';

const base = () => ({
  item: { id: 'm1', role: 'assistant' as const, content: 'hello', timestamp: 1 } as any,
  index: 0,
  displayMessagesLength: 3,
  animateLastN: 0,
  imageModelLoaded: false,
  isStreaming: false,
  isGeneratingImage: false,
  showGenerationDetails: false,
  onCopy: () => {}, onRetry: () => {}, onEdit: () => {}, onGenerateImage: () => {}, onImagePress: () => {},
});

describe('chatBugHunt: MessageRenderer memo', () => {
  it('re-renders when the project-save action appears or goes away', () => {
    const prev = base();
    const withSave = { ...prev, onSaveToProject: () => {} };
    expect(messageRendererPropsEqual(prev as any, withSave as any)).toBe(false);
    expect(messageRendererPropsEqual(withSave as any, prev as any)).toBe(false);
  });

  it('still skips when only unrelated fresh callbacks change', () => {
    const prev = base();
    const next = { ...prev, onCopy: () => {}, onRetry: () => {}, onDelete: () => {} };
    expect(messageRendererPropsEqual(prev as any, next as any)).toBe(true);
  });
});
