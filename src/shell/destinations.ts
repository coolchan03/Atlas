/**
 * Where each Atlantis destination goes, in one place, so the phone bar, the More page, the tablet rail and the desktop
 * sidebar open the same screens. Routes are existing screens; nothing here owns data. Every press passes the live
 * readiness guard (audit A01) so a blocked or undeclared route shows its missing setup instead of opening.
 */
import { openScreenGuarded } from '../navigation/navigateGuarded';

export const go = (screen: string, params?: object): void => {
  void openScreenGuarded(screen, params);
};
export const goTab = (tab: string): void => go('Main', { screen: tab });

/** The emergency shortcut: always one tap from the shell, opens the Atlas emergency agent's screen, works offline. */
export const openEmergency = (): void => go('Emergency');
