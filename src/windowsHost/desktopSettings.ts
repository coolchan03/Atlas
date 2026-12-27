/**
 * Choices for the Windows-only helpers, kept per computer: whether the model may look at and use the screen (off until the
 * person turns it on), and whether web search starts the local SearXNG server when it is set up.
 */
import { create } from 'zustand';
import { notifyAvailabilityChanged } from '../platform/availabilityEvents';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface DesktopSettings {
  screenControl: boolean;
  localSearch: boolean;
  setScreenControl: (on: boolean) => void;
  setLocalSearch: (on: boolean) => void;
}

export const useDesktopSettings = create<DesktopSettings>()(persist((set) => ({
  screenControl: false,
  localSearch: false,
  setScreenControl: (screenControl) => set({ screenControl }),
  setLocalSearch: (localSearch) => set({ localSearch }),
}), { name: 'atlas-desktop-settings', version: 1, storage: createJSONStorage(() => AsyncStorage) }));

// Screen-control setting changes refresh mounted action gates on Windows.
useDesktopSettings.subscribe((state, previous) => {
  if (state.screenControl !== previous.screenControl) notifyAvailabilityChanged();
});
