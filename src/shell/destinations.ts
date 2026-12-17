/**
 * Where each Atlantis destination goes, in one place, so the phone bar, the More page, the tablet rail and the desktop
 * sidebar open the same screens. Routes are existing screens; nothing here owns data.
 */
import { navigationRef } from '../utils/navigationRef';

export const go = (screen: string, params?: object): void => {
  if (navigationRef.isReady()) (navigationRef as any).navigate(screen, params);
};
export const goTab = (tab: string): void => go('Main', { screen: tab });

/** The emergency shortcut: always one tap from the shell, opens the Atlas emergency agent's screen, works offline. */
export const openEmergency = (): void => go('Emergency');
