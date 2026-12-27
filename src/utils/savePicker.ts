/** Shared handling for device save pickers: a closed picker is not an error, and an empty reply is not a save. */
import { isErrorWithCode, errorCodes } from '@react-native-documents/picker';

export interface SavedPickerEntry { name?: string | null }

/** True when the person closed the save picker instead of choosing a place. */
export function isPickerCanceled(error: unknown): boolean {
  return isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED;
}

/** The saved file name, or null when the picker returned no saved file at all. */
export function savedPickerName(result: SavedPickerEntry[] | null | undefined, fallback: string): string | null {
  const first = Array.isArray(result) ? result[0] : undefined;
  if (!first) return null;
  const name = first.name;
  return typeof name === 'string' && name.trim() ? name : fallback;
}

/** Awaits a save-picker call and turns a closed picker or an empty reply into null. */
export async function pickSavedName(result: Promise<SavedPickerEntry[] | null | undefined>, fallback: string): Promise<string | null> {
  try {
    return savedPickerName(await result, fallback);
  } catch (error) {
    if (isPickerCanceled(error)) return null;
    throw error;
  }
}
