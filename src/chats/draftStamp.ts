/** One revision of one composer draft. A pending rewrite is bound to the stamp it was started from. */
export interface DraftStamp {
  /** The chat or composer draft the text belongs to. */
  draftId: string;
  /** Goes up on every text change within the same draft; a different draft starts again at zero. */
  revision: number;
}

export const initialDraftStamp = (draftId: string): DraftStamp => ({ draftId, revision: 0 });

/** The draft id for a composer: saved drafts are keyed by chat, private and new chats have their own identity. */
export const composerDraftId = (privateChat: boolean, draftKey: string): string => `${privateChat ? 'private' : 'chat'}:${draftKey}`;

/** The next stamp for a draft. A text change moves the revision on; switching drafts starts again at zero. */
export function advanceDraftStamp(previous: DraftStamp, draftId: string, textChanged: boolean): DraftStamp {
  if (previous.draftId !== draftId) return { draftId, revision: 0 };
  return textChanged ? { draftId, revision: previous.revision + 1 } : previous;
}

/** True only when both stamps name the same draft at the same revision. */
export function sameDraftStamp(a: DraftStamp | null | undefined, b: DraftStamp | null | undefined): boolean {
  return !!a && !!b && a.draftId === b.draftId && a.revision === b.revision;
}
