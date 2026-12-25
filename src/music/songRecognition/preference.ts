/** Persisted opt-in for song recognition. Off by default and always requires the person to turn it on. */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const SONG_RECOGNITION_PREF_KEY = 'atlas-song-recognition-enabled-v1';

export async function loadRecognitionPreference(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(SONG_RECOGNITION_PREF_KEY)) === '1'; } catch { return false; }
}

export async function saveRecognitionPreference(enabled: boolean): Promise<void> {
  try { await AsyncStorage.setItem(SONG_RECOGNITION_PREF_KEY, enabled ? '1' : '0'); } catch { /* choice still applies for this session */ }
}
