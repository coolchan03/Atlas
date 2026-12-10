import { logIgnored } from '../../utils/logIgnored';
import RNFS from 'react-native-fs';
import { unzip } from 'react-native-zip-archive';
import { ONNXImageModel, PersistedDownloadInfo } from '../../types';
import { backgroundDownloadService } from '../backgroundDownloadService';
import { downloadCoreMLTokenizerFiles, resolveCoreMLModelDir } from '../../utils/coreMLModelUtils';
import { ensureImageExtractionComplete, validateImageModelDir } from '../../utils/imageModelIntegrity';
import logger from '../../utils/logger';

interface SyncCompletedImageDownloadsOpts {
  imageModelsDir: string;
  persistedDownloads: Record<string, PersistedDownloadInfo>;
  clearDownloadCallback: (downloadId: string) => void;
  getDownloadedImageModels: () => Promise<ONNXImageModel[]>;
  addDownloadedImageModel: (model: ONNXImageModel) => Promise<void>;
}

function isRecoverableImageDownload(metadata: PersistedDownloadInfo | undefined): metadata is PersistedDownloadInfo {
  return !!metadata && metadata.modelId.startsWith('image:') && !!metadata.imageDownloadType;
}

function buildRecoveredImageModel(
  metadata: PersistedDownloadInfo,
  imageModelId: string,
  modelPath: string,
): ONNXImageModel {
  return {
    id: imageModelId,
    name: metadata.imageModelName || imageModelId,
    description: metadata.imageModelDescription || 'Recovered image model',
    modelPath,
    downloadedAt: new Date().toISOString(),
    size: metadata.imageModelSize || metadata.totalBytes,
    style: metadata.imageModelStyle,
    backend: metadata.imageModelBackend as ONNXImageModel['backend'],
  };
}

async function recoverZipDownload(opts: {
  metadata: PersistedDownloadInfo;
  downloadId: string;
  imageModelsDir: string;
  modelDir: string;
}): Promise<string> {
  const { metadata, downloadId, imageModelsDir, modelDir } = opts;
  const zipPath = `${imageModelsDir}/${metadata.fileName}`;
  if (!(await RNFS.exists(imageModelsDir))) await RNFS.mkdir(imageModelsDir);
  try {
    await backgroundDownloadService.moveCompletedDownload(downloadId, zipPath);
  } catch {
    if (!(await RNFS.exists(zipPath))) throw new Error('Completed image zip not found');
  }

  if (!(await RNFS.exists(modelDir))) await RNFS.mkdir(modelDir);
  await unzip(zipPath, modelDir);

  if (metadata.imageModelBackend === 'mnn' || metadata.imageModelBackend === 'qnn') {
    await ensureImageExtractionComplete({
      backend: metadata.imageModelBackend,
      modelDir,
      zipPath,
      modelId: metadata.modelId.replace('image:', ''),
    });
  }
  await RNFS.unlink(zipPath).catch(logIgnored('RNFS.unlink(zipPath)'));

  if (metadata.imageModelBackend === 'coreml') {
    return resolveCoreMLModelDir(modelDir);
  }
  return modelDir;
}

async function recoverMultifileDownload(
  metadata: PersistedDownloadInfo,
  modelDir: string,
): Promise<string> {
  if (metadata.imageModelBackend === 'coreml') {
    const resolvedModelDir = await resolveCoreMLModelDir(modelDir);
    if (metadata.imageModelRepo) {
      await downloadCoreMLTokenizerFiles(resolvedModelDir, metadata.imageModelRepo);
    }
    return resolvedModelDir;
  }
  if (metadata.imageModelBackend === 'mnn' || metadata.imageModelBackend === 'qnn') {
    const integrity = await validateImageModelDir(modelDir, metadata.imageModelBackend);
    if (!integrity.complete) {
      throw new Error(`Recovered image model is incomplete: ${integrity.missing.join(', ')}`);
    }
  }
  return modelDir;
}

export async function syncCompletedImageDownloads(opts: SyncCompletedImageDownloadsOpts): Promise<ONNXImageModel[]> {
  const {
    imageModelsDir,
    persistedDownloads,
    clearDownloadCallback,
    getDownloadedImageModels,
    addDownloadedImageModel,
  } = opts;

  const activeDownloads = await backgroundDownloadService.getActiveDownloads();
  const recovered: ONNXImageModel[] = [];
  const existingModels = await getDownloadedImageModels();
  const existingIds = new Set(existingModels.map(m => m.id));

  for (const download of activeDownloads) {
    if (download.status !== 'completed') continue;
    const metadata = persistedDownloads[download.downloadId];
    if (!isRecoverableImageDownload(metadata)) continue;

    const imageModelId = metadata.modelId.replace('image:', '');
    if (existingIds.has(imageModelId)) {
      clearDownloadCallback(download.downloadId);
      continue;
    }

    try {
      const modelDir = `${imageModelsDir}/${imageModelId}`;
      const modelPath = metadata.imageDownloadType === 'zip'
        ? await recoverZipDownload({
          metadata,
          downloadId: download.downloadId,
          imageModelsDir,
          modelDir,
        })
        : await recoverMultifileDownload(metadata, modelDir);

      // The recovery transaction commits only after extraction/tokenizer
      // validation is complete, mirroring the normal download path.
      if (!(await RNFS.exists(modelDir))) await RNFS.mkdir(modelDir);
      await RNFS.writeFile(`${modelDir}/_ready`, '', 'utf8');
      const imageModel = buildRecoveredImageModel(metadata, imageModelId, modelPath);
      await addDownloadedImageModel(imageModel);
      existingIds.add(imageModel.id);
      recovered.push(imageModel);
      clearDownloadCallback(download.downloadId);
    } catch (error) {
      // Preserve recovery metadata and report an actionable diagnostic rather
      // than silently losing the failure every time the app starts.
      logger.warn(`[ImageDownloadRecovery] Could not restore ${imageModelId}; will retry on next startup:`, error);
    }
  }

  return recovered;
}
