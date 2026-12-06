import { chunkDocument } from '../../src/services/rag/chunking';

it('preserves even one character of a deliberate shared note without indexing blank text', () => {
  expect(chunkDocument('OK')).toEqual([]);
  expect(chunkDocument('OK', {minChunkLength: 1})).toEqual([{content:'OK',position:0}]);
  expect(chunkDocument('  ', {minChunkLength: 1})).toEqual([]);
});