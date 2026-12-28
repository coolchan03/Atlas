/** Imports a downloaded image-model ZIP package (MNN/QNN/Core ML) with integrity checks. */
import { logIgnored } from '../utils/logIgnored';
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { extractImageModelZip } from '../utils/imageZipExtractor';
import { showAlert, type AlertState } from '../components/CustomAlert';
import { modelManager } from '../services';
import { resolveCoreMLModelDir } from '../utils/coreMLModelUtils';
import { ensureImageExtractionComplete, resolveImageModelDir, validateImageModelDir } from '../utils/imageModelIntegrity';
import type { ONNXImageModel } from '../types';

export type ZipImportDeps = {
  addDownloadedImageModel: (model: ONNXImageModel) => void;
  activeImageModelId: string | null;
  setActiveImageModelId: (id: string | null) => void;
  setImportProgress: (p: { fraction: number; fileName: string } | null) => void;
  setAlertState: (s: AlertState) => void;
};

async function getDirectorySize(dirPath: string): Promise<number> {
  let total = 0;
  const items = await RNFS.readDir(dirPath);
  for (const item of items) {
    if (item.isDirectory()) {
      total += await getDirectorySize(item.path);
    } else {
      const size = typeof item.size === 'string' ? Number.parseInt(item.size, 10) : (item.size || 0);
      total += size;
    }
  }
  return total;
}

/**
 * Android image models (Stable Diffusion for local-dream). Inside the zip (top level or one folder down):
 *  - CPU/GPU (MNN): unet.mnn, vae_decoder.mnn, tokenizer.json and clip.mnn (or clip_v2.mnn + its .bin files)
 *  - NPU (QNN, Snapdragon): unet.bin, vae_decoder.bin, tokenizer.json and clip.bin (or clip.mnn)
 */
export async function findAndroidImageModel(root: string): Promise<{ dir?: string; backend?: 'mnn' | 'qnn'; problem: string }> {
  for (const backend of ['mnn', 'qnn'] as const) {
    const dir = await resolveImageModelDir(root, backend);
    if (!dir) continue;
    const integrity = await validateImageModelDir(dir, backend);
    if (!integrity.complete) {
      return {
        problem: `The zip contains a ${backend.toUpperCase()} image model but is missing or has empty files: ${integrity.missing.join(', ')}. Re-download the complete model package and try again.`,
      };
    }
    return { dir, backend, problem: '' };
  }
  return { problem: 'No image model found in this zip. It needs a complete MNN package (unet.mnn) or QNN package (unet.bin). If you downloaded it, the download may not have finished.' };
}

/** Extracts and registers a ZIP image package. Returns null (and shows why) when the package is not valid. */
export async function importImageModelZip(sourceUri: string, fileName: string, deps: ZipImportDeps): Promise<ONNXImageModel | null> {
  const { addDownloadedImageModel, activeImageModelId, setActiveImageModelId, setImportProgress, setAlertState } = deps;
  const imageModelsDir = modelManager.getImageModelsDirectory();
  const modelId = `local_${fileName.replaceAll(/\.zip$/gi, '').replaceAll(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}`;
  const modelDir = `${imageModelsDir}/${modelId}`;
  const zipPath = `${imageModelsDir}/${modelId}.zip`;
  try {
    if (!(await RNFS.exists(imageModelsDir))) await RNFS.mkdir(imageModelsDir);
    setImportProgress({ fraction: 0.1, fileName });
    if (Platform.OS === 'ios') await RNFS.moveFile(sourceUri, zipPath);
    else await RNFS.copyFile(sourceUri, zipPath);
    setImportProgress({ fraction: 0.5, fileName });
    if (!(await RNFS.exists(modelDir))) await RNFS.mkdir(modelDir);
    setImportProgress({ fraction: 0.6, fileName });
    await extractImageModelZip(zipPath, modelDir);
    setImportProgress({ fraction: 0.85, fileName });
    const dirContents = await RNFS.readDir(modelDir);
    const hasMLModelC = dirContents.some(f => f.name.endsWith('.mlmodelc'));
    const hasNestedMLModelC = Platform.OS === 'ios' && !hasMLModelC && dirContents.some(f => f.isDirectory());
    let resolvedModelDir = modelDir;
    let backend: 'mnn' | 'qnn' | 'coreml' | undefined;
    if (Platform.OS === 'android') {
      // Atlas: find the model files even when the zip holds them inside a folder, and say what's missing.
      const found = await findAndroidImageModel(modelDir);
      if (!found.dir) {
        await RNFS.unlink(zipPath).catch(logIgnored('RNFS.unlink(zipPath)'));
        await RNFS.unlink(modelDir).catch(logIgnored('RNFS.unlink(modelDir)'));
        setImportProgress(null);
        setAlertState(showAlert('Not an image model', found.problem));
        return null;
      }
      resolvedModelDir = found.dir;
      backend = found.backend;
    } else if (hasMLModelC || hasNestedMLModelC) {
      backend = 'coreml';
      resolvedModelDir = await resolveCoreMLModelDir(modelDir);
    } else {
      const hasMNN = dirContents.some(f => f.name.endsWith('.mnn'));
      const hasQNN = dirContents.some(f => f.name.endsWith('.bin') || f.name.includes('qnn'));
      if (hasMNN) backend = 'mnn';
      else if (hasQNN) backend = 'qnn';
    }
    if (backend === 'mnn' || backend === 'qnn') {
      await ensureImageExtractionComplete({ backend, modelDir, zipPath, modelId });
    }
    await RNFS.unlink(zipPath).catch(logIgnored('RNFS.unlink(zipPath)'));
    const totalSize = await getDirectorySize(resolvedModelDir);
    setImportProgress({ fraction: 0.95, fileName });
    const modelName = fileName.replaceAll(/\.zip$/gi, '').replaceAll(/[_-]/g, ' ');
    const imageModel: ONNXImageModel = {
      id: modelId, name: modelName, description: 'Locally imported image model',
      modelPath: resolvedModelDir, downloadedAt: new Date().toISOString(), size: totalSize, backend,
    };
    await modelManager.addDownloadedImageModel(imageModel);
    addDownloadedImageModel(imageModel);
    if (!activeImageModelId) setActiveImageModelId(imageModel.id);
    setImportProgress({ fraction: 1, fileName });
    setAlertState(showAlert('Success', `${modelName} imported successfully!`));
    return imageModel;
  } catch (error) {
    // A failed copy, unzip or integrity check must not leave the zip and a half-extracted folder behind:
    // they are not registered, so the person could never delete them from the app.
    await RNFS.unlink(zipPath).catch(logIgnored('RNFS.unlink(zipPath)'));
    await RNFS.unlink(modelDir).catch(logIgnored('RNFS.unlink(modelDir)'));
    throw error;
  }
}
