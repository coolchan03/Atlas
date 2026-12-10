import { Alert } from 'react-native';
/**
 * Lessons and courses need a model that can hold a long plan. Under 1 billion parameters the lesson is often thin or
 * wrong, so the person is warned before a course is written with one. Pure: the caller passes the active model's size.
 */
export const SMALL_MODEL_PARAMS = 1;

export function smallModelWarning(paramCount: number | null | undefined): string | null {
  if (paramCount === null || paramCount === undefined || !Number.isFinite(paramCount)) return null;
  if (paramCount >= SMALL_MODEL_PARAMS) return null;
  return `The model you are using has about ${paramCount}B parameters. Models under ${SMALL_MODEL_PARAMS}B often write thin or wrong lessons. A larger model writes better courses. Continue anyway?`;
}

/** The active model's size, from the downloaded models list (undefined when no model is active or its size is unknown). */
export function activeModelParams(): number | undefined {
  const { useAppStore } = require('../stores');
  const st = useAppStore.getState();
  return st.downloadedModels.find((m: { id: string }) => m.id === st.activeModelId)?.paramCount;
}

/** Asks before a course is written with a small model. Resolves true when the person chooses to continue. */
export function confirmSmallModel(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert('A small model', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Continue', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/** Asks the person first when the active model is too small for a good course. True when the course may be written. */
export async function confirmIfSmallModel(): Promise<boolean> {
  const warning = smallModelWarning(activeModelParams());
  return warning ? confirmSmallModel(warning) : true;
}
