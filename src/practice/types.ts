import type { Client } from './clients';

/** Project-owned business data. It travels with project metadata so PIN-protected projects encrypt it too. */
export interface PracticeWorkspace {
  clients: Client[];
  business: string;
  letterTemplate: string;
  setupDone: string[];
  idealClient: string;
}
