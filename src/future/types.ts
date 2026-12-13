/** A place held for a feature that is planned but not built. Nothing in the app reads these yet. */
export type FuturePlatform = 'android' | 'windows' | 'both';

export interface FutureSlot {
  id: string;
  title: string;
  platform: FuturePlatform;
  /** The plan for this feature, under docs/future. */
  plan: string;
  status: 'placeholder';
}
