import React from 'react';
import { render } from '@testing-library/react-native';
import { FileSourcePanels } from '../../../src/screens/ModelsScreen/FileSourcePanels';
import { createDownloadedModel } from '../../utils/factories';
import type { ModelInfo } from '../../../src/types';

jest.mock('../../../src/components/models/ModelSourcePanel', () => {
  const { Text, View } = require('react-native');
  return {
    ModelSourcePanel: (props: any) => (
      <View testID={props.testID}>
        <Text>{`${props.source.role}:${props.showImport === false ? 'no-import' : 'import'}`}</Text>
      </View>
    ),
  };
});

jest.mock('../../../src/services', () => ({
  modelManager: { attachMmProj: jest.fn(async () => undefined) },
}));

const model = {
  id: 'vision-model', name: 'Vision', author: 'tester', description: '', downloads: 0, likes: 0,
  tags: [], lastModified: '', files: [],
} as unknown as ModelInfo;

const file = {
  name: 'vision-model-q4.gguf', size: 100, quantization: 'Q4_K_M', downloadUrl: 'https://example.com/main',
  mmProjFile: { name: 'mmproj.gguf', size: 10, downloadUrl: 'https://example.com/mmproj' },
  shards: [
    { name: 'part-1.gguf', size: 40, downloadUrl: 'https://example.com/part1' },
    { name: 'part-2.gguf', size: 50, downloadUrl: 'https://example.com/part2' },
  ],
};

it('shows the main, vision and shard source panels and enables vision attach only for a llama model', () => {
  const llama = render(<FileSourcePanels model={model} file={file} downloadedModel={createDownloadedModel({ engine: 'llama' })} index={0} />);
  expect(llama.getByTestId('file-source-0')).toHaveTextContent('main:import');
  expect(llama.getByTestId('file-source-0-vision-0')).toHaveTextContent('vision:import');
  expect(llama.getByTestId('file-source-0-shard-0')).toHaveTextContent('shard:no-import');
  expect(llama.getByTestId('file-source-0-shard-1')).toHaveTextContent('shard:no-import');

  const litert = render(<FileSourcePanels model={model} file={file} downloadedModel={createDownloadedModel({ engine: 'litert' })} index={1} />);
  expect(litert.getByTestId('file-source-1-vision-0')).toHaveTextContent('vision:no-import');
});
