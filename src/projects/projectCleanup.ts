/**
 * Removes records kept outside the project object when a project is deleted for good: its Business Profile, leads,
 * sales prospects, scheduled lead checks, book pipeline and run state, and widgets placed in the project. Undo calls
 * this only after its wait ends, so bringing a project back brings these records back too. Other projects' records
 * stay untouched.
 *
 * Each store registers its own cleaner in storeRefs when its module loads. That keeps this module free of imports from
 * the stores (which import the project store), so there is no import cycle.
 */
import { runRegisteredProjectCleaners } from '../stores/storeRefs';

export function cleanupProjectRecords(projectId: string): void {
  if (!projectId) return;
  runRegisteredProjectCleaners(projectId);
}
