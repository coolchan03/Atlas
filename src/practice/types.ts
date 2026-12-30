import type { Client } from './clients';
import type { BusinessRecord } from './register';

/** Project-owned business data. It travels with project metadata so PIN-protected projects encrypt it too. */
export interface PracticeWorkspace {
  clients: Client[];
  records?: BusinessRecord[];
  business: string;
  letterTemplate: string;
  /** Ids of deleted clients, deadlines and time entries, so merging another device does not bring them back. */
  removed?: string[];
  setupDone: string[];
  idealClient: string;
}
