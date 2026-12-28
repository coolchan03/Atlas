/** MODEL-05 source panels for one catalog file: main file, its vision projector and its shards. */
import React from 'react';
import { View } from 'react-native';
import { ModelSourcePanel } from '../../components/models/ModelSourcePanel';
import { companionSource, textFileSource } from '../../models/browserDownload';
import type { PickedFile } from '../../models/useBrowserImport';
import { modelManager } from '../../services';
import type { DownloadedModel, ModelFile, ModelInfo } from '../../types';

export const FileSourcePanels: React.FC<{
  model: ModelInfo;
  file: ModelFile;
  downloadedModel?: DownloadedModel;
  index: number;
  style?: object;
}> = ({ model, file, downloadedModel, index, style }) => {
  const mainSource = {
    ...textFileSource(model, file),
    shards: file.shards?.map((shard) => ({ name: shard.name, sizeBytes: shard.size, downloadUrl: shard.downloadUrl })),
  };
  const companions = file.mmProjFile ? [companionSource(model, file.mmProjFile, 'vision')] : [];
  const attachVision = downloadedModel && downloadedModel.engine === 'llama'
    ? async (picked: PickedFile) => {
      await modelManager.attachMmProj(downloadedModel.id, { uri: picked.uri, fileName: picked.name, size: picked.size ?? undefined }, () => undefined);
      return `${picked.name} checked and attached to ${downloadedModel.name}.`;
    }
    : undefined;
  return (
    <View style={style}>
      <ModelSourcePanel source={mainSource} companions={companions} testID={`file-source-${index}`} compact />
      {companions.map((companion, companionIndex) => (
        <ModelSourcePanel
          key={companion.key}
          source={companion}
          testID={`file-source-${index}-vision-${companionIndex}`}
          compact
          showImport={!!attachVision}
          attach={attachVision}
        />
      ))}
      {(file.shards ?? []).map((shard, shardIndex) => (
        <ModelSourcePanel
          key={`${shard.name}-${shardIndex}`}
          source={companionSource(model, { name: shard.name, size: shard.size, downloadUrl: shard.downloadUrl }, 'shard')}
          testID={`file-source-${index}-shard-${shardIndex}`}
          compact
          showImport={false}
        />
      ))}
    </View>
  );
};
