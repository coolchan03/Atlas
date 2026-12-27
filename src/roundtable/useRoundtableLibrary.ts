/** Saved-roundtable actions shared by the setup list and the transcript actions. */
import { Alert } from 'react-native';
import type { Session } from './engine';
import { createRerunSession } from './rerun';
import { useRoundtables } from './store';
import {
  archiveProjectRoundtable, deleteProjectRoundtable, restoreProjectRoundtable,
} from './projectSessions';

export function useRoundtableLibrary(options: {
  projectId?: string;
  session: Session | null;
  leave: () => void;
  run: (session: Session) => void | Promise<void>;
}) {
  const { projectId, session, leave, run } = options;
  const archiveSaved = (id: string) => {
    try {
      if (projectId) archiveProjectRoundtable(projectId, id); else useRoundtables.getState().archive(id);
      if (session?.id === id) leave();
    } catch (error) { Alert.alert('Roundtable', (error as Error).message); }
  };
  const restoreSaved = (id: string) => {
    try {
      if (projectId) restoreProjectRoundtable(projectId, id); else useRoundtables.getState().restore(id);
    } catch (error) { Alert.alert('Roundtable', (error as Error).message); }
  };
  const deleteSaved = (id: string) => {
    try {
      if (projectId) deleteProjectRoundtable(projectId, id); else useRoundtables.getState().remove(id);
      if (session?.id === id) leave();
    } catch (error) { Alert.alert('Roundtable', (error as Error).message); }
  };
  const confirmDeleteCurrent = (currentSession: Session) => {
    Alert.alert('Delete roundtable permanently?', `"${currentSession.topic}" and its transcript will be removed from this device. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteSaved(currentSession.id) },
    ]);
  };
  const rerunSaved = (original: Session) => {
    try { void run(createRerunSession(original)); }
    catch (error) { Alert.alert('Roundtable', (error as Error).message); }
  };
  return { archiveSaved, restoreSaved, deleteSaved, confirmDeleteCurrent, rerunSaved };
}
