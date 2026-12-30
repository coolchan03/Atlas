/**
 * Picks a small square-friendly picture for a project. It is kept inside the project record as a data address, so it
 * goes wherever the project goes (backup, sync, export) and is removed with it, with no separate file to clean up.
 */
import { launchImageLibrary } from 'react-native-image-picker';

export const PROJECT_IMAGE_LIMIT = 400_000;

export async function pickProjectImage(): Promise<{ image?: string; error?: string }> {
  const result = await launchImageLibrary({ mediaType: 'photo', quality: 0.8, maxWidth: 256, maxHeight: 256, includeBase64: true });
  if (result.didCancel) return {};
  const asset = result.assets?.[0];
  if (!asset?.base64) return { error: result.errorMessage || 'That picture could not be read.' };
  if (asset.base64.length > PROJECT_IMAGE_LIMIT) return { error: 'That picture is too large. Choose a smaller one.' };
  return { image: `data:${asset.type || 'image/jpeg'};base64,${asset.base64}` };
}
