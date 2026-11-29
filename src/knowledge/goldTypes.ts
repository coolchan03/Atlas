/** The shape of a test case for the reviewer, kept apart so the scoring and the person's own cases can both use it without importing each other. */
export type Expected = 'approve' | 'review' | 'reject';
export interface GoldCase { id: string; why: string; expected: Expected; original: string; finding: string; quote?: string }
