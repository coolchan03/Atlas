/** The words a voice call heard, held until the person sends or drops them. Only when "Check first" is on. */
import { useEffect, useState } from 'react';
import { useAtlasVoiceStore } from '../../atlasVoice/store';
import type { MediaAttachment } from '../../types';

export function useVoiceReview(conversationId: string | null | undefined, inCall: boolean) {
  const reviewFirst = useAtlasVoiceStore((s) => s.reviewFirst);
  const [heard, setHeard] = useState<{ text: string; attachment?: MediaAttachment } | null>(null);
  // Words heard for one chat or call are never sent into another.
  useEffect(() => { setHeard(null); }, [conversationId, inCall]);
  return {
    hold: reviewFirst ? (text: string, attachment?: MediaAttachment) => setHeard({ text, attachment }) : undefined,
    /** What the call screen needs: the words waiting, what to do with them, and no listening while they wait. */
    callProps: (disabled: boolean | undefined, send: (text: string, attachment?: MediaAttachment) => void) => ({
      disabled: disabled || !!heard,
      heard: heard?.text,
      // Corrected words go without the recording, or a model that listens to audio could follow the recording instead.
      onSendHeard: (text: string) => { send(text, text === heard?.text.trim() ? heard?.attachment : undefined); setHeard(null); },
      onDiscardHeard: () => setHeard(null),
    }),
  };
}
