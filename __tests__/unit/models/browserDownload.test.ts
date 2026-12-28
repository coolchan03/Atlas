/**
 * MODEL-05 pure rules: public source facts and links, gated handling, token redaction,
 * pending browser imports and the browser-open result.
 */
import {
  browserOpenPlan,
  buildSourceInfo,
  companionSource,
  copyLinkFor,
  dependencySource,
  entrySource,
  hfFilePageUrl,
  hfResolveUrl,
  hostOf,
  imageModelSource,
  isGatedValue,
  isHttpUrl,
  openInBrowser,
  parseHuggingFaceLink,
  pendingFromSource,
  sourceFacts,
  sourceFromPending,
  textFileSource,
  toPublicLink,
  viewPageUrl,
} from '../../../src/models/browserDownload';

const SECRET_TOKEN = 'hf_secret_token_value';

describe('browserDownload links', () => {
  it('parses Hugging Face model, tree, blob and resolve links', () => {
    expect(parseHuggingFaceLink('https://huggingface.co/org/model')).toMatchObject({
      repoId: 'org/model', revision: 'main', path: '', kind: 'root', direct: false,
    });
    expect(parseHuggingFaceLink('https://huggingface.co/org/model/tree/v2')).toMatchObject({
      repoId: 'org/model', revision: 'v2', kind: 'tree', direct: false,
    });
    expect(parseHuggingFaceLink('https://huggingface.co/org/model/blob/main/sub/file.gguf')).toMatchObject({
      repoId: 'org/model', revision: 'main', path: 'sub/file.gguf', kind: 'blob', direct: false,
    });
    expect(parseHuggingFaceLink('https://huggingface.co/org/model/resolve/main/model-Q4.gguf?download=true')).toMatchObject({
      repoId: 'org/model', revision: 'main', path: 'model-Q4.gguf', kind: 'resolve', direct: true,
    });
    expect(parseHuggingFaceLink('https://hf.co/org/model/raw/v3/a.gguf')).toMatchObject({
      repoId: 'org/model', revision: 'v3', path: 'a.gguf', kind: 'raw', direct: true,
    });
    expect(parseHuggingFaceLink('https://example.com/org/model')).toBeNull();
    expect(parseHuggingFaceLink('not a url')).toBeNull();
  });

  it('builds public URLs without credentials or tokens', () => {
    expect(hfResolveUrl('org/model', 'main', 'folder/my file.gguf')).toBe(
      'https://huggingface.co/org/model/resolve/main/folder/my%20file.gguf',
    );
    expect(hfFilePageUrl('org/model', 'main', 'model.gguf')).toBe(
      'https://huggingface.co/org/model/blob/main/model.gguf',
    );
    expect(toPublicLink(`https://huggingface.co/org/model/resolve/main/model.gguf?token=${SECRET_TOKEN}`))
      .toBe('https://huggingface.co/org/model/resolve/main/model.gguf');
    const signed = toPublicLink(`https://cdn.example.com/a.gguf?token=${SECRET_TOKEN}&sig=abc&part=1#frag`);
    expect(signed).toBe('https://cdn.example.com/a.gguf?part=1');
    expect(toPublicLink(`https://user:pass@cdn.example.com/a.gguf?X-Amz-Signature=abc&X-Amz-Expires=5&ok=1`))
      .toBe('https://cdn.example.com/a.gguf?ok=1');
    expect(toPublicLink('javascript:alert(1)')).toBe('');
  });

  it('recognises hosts, http links and gated values', () => {
    expect(hostOf('https://www.huggingface.co/org/model')).toBe('huggingface.co');
    expect(hostOf('file:///tmp/model.gguf')).toBe('');
    expect(isHttpUrl('https://huggingface.co/org/model')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isGatedValue(true)).toBe(true);
    expect(isGatedValue('auto')).toBe(true);
    expect(isGatedValue('manual')).toBe(true);
    expect(isGatedValue('false')).toBe(false);
    expect(isGatedValue('')).toBe(false);
    expect(isGatedValue(undefined)).toBe(false);
  });
});

describe('browserDownload source records', () => {
  it('builds a complete Hugging Face source record', () => {
    const source = buildSourceInfo({
      modelId: 'org/model', fileName: 'model-Q4.gguf', sizeBytes: 2048,
      revision: 'abc123', gated: 'auto', sha256: 'ABC', quantization: 'Q4_K_M',
    });
    expect(source).toMatchObject({
      key: 'text:org/model/model-Q4.gguf',
      modelId: 'org/model', modelType: 'text', fileName: 'model-Q4.gguf',
      publisher: 'org', host: 'huggingface.co', revision: 'abc123', sizeBytes: 2048,
      pageUrl: 'https://huggingface.co/org/model',
      sourceUrl: 'https://huggingface.co/org/model/blob/abc123/model-Q4.gguf',
      downloadUrl: 'https://huggingface.co/org/model/resolve/abc123/model-Q4.gguf',
      gated: true, sha256: 'ABC', quantization: 'Q4_K_M', role: 'main',
    });
    const facts = sourceFacts(source);
    expect(facts.map((fact) => fact.label)).toEqual(['File', 'Publisher', 'Host', 'Revision', 'Size']);
    expect(facts.find((fact) => fact.label === 'File')?.value).toBe('model-Q4.gguf');
    expect(facts.find((fact) => fact.label === 'Revision')?.value).toBe('abc123');
  });

  it('keeps a non-Hugging Face link public and never stores its token', () => {
    const source = buildSourceInfo({
      fileName: 'file.zip',
      downloadUrl: `https://files.example.com/x/file.zip?token=${SECRET_TOKEN}`,
      pageUrl: 'https://files.example.com/x',
      publisher: 'Acme',
      sizeBytes: 100,
    });
    expect(source.downloadUrl).toBe('https://files.example.com/x/file.zip');
    expect(source.pageUrl).toBe('https://files.example.com/x');
    expect(source.sourceUrl).toBe('https://files.example.com/x');
    expect(source.publisher).toBe('Acme');
    expect(source.host).toBe('files.example.com');
    expect(copyLinkFor(source)).not.toContain(SECRET_TOKEN);
  });

  it('builds text file and companion sources with their roles', () => {
    const model = { id: 'org/model', author: 'org', gated: false };
    const main = textFileSource(model, {
      name: 'model.gguf', size: 100, downloadUrl: 'https://huggingface.co/org/model/resolve/main/model.gguf',
    });
    expect(main.role).toBe('main');
    expect(main.publisher).toBe('org');
    const vision = companionSource(model, {
      name: 'mmproj.gguf', size: 10, downloadUrl: 'https://huggingface.co/org/model/resolve/main/mmproj.gguf',
    }, 'vision');
    expect(vision.role).toBe('vision');
    expect(vision.fileName).toBe('mmproj.gguf');
    expect(vision.sourceUrl).toContain('/blob/main/mmproj.gguf');
  });

  it('builds image model sources from Core ML files and repos', () => {
    const source = imageModelSource({
      id: 'local_sdxl', repo: 'apple/coreml-stable-diffusion', fileName: 'compiled.zip',
      downloadUrl: 'https://huggingface.co/apple/coreml-stable-diffusion/resolve/main/compiled.zip',
      size: 4096, gated: false, revision: 'v1',
    });
    expect(source.modelType).toBe('image');
    expect(source.publisher).toBe('apple');
    expect(source.host).toBe('huggingface.co');
    expect(source.revision).toBe('v1');
    expect(source.sizeBytes).toBe(4096);
    expect(source.pageUrl).toBe('https://huggingface.co/apple/coreml-stable-diffusion');
    const coreml = imageModelSource({
      id: 'local_coreml',
      _coremlFiles: [{ relativePath: 'model.mlmodelc', downloadUrl: 'https://huggingface.co/org/m/resolve/main/model.mlmodelc', size: 12 }],
    });
    expect(coreml.fileName).toBe('model.mlmodelc');
    expect(coreml.publisher).toBe('org');
    const bare = imageModelSource({ id: 'apple', fileName: 'local.zip', downloadUrl: 'https://cdn.example.com/local.zip?token=x' });
    expect(bare.downloadUrl).toBe('https://cdn.example.com/local.zip');
    expect(bare.host).toBe('cdn.example.com');
  });

  it('derives source facts for queue entries and dependency files', () => {
    const text = entrySource({
      modelKey: 'org/model/model.gguf', downloadId: 'd1', modelId: 'org/model', fileName: 'model.gguf',
      quantization: 'Q4_K_M', modelType: 'text', status: 'failed', bytesDownloaded: 10, totalBytes: 100,
      combinedTotalBytes: 100, progress: 0.1, createdAt: 1,
    } as any);
    expect(text).toMatchObject({ fileName: 'model.gguf', publisher: 'org', host: 'huggingface.co', sizeBytes: 100 });
    const image = entrySource({
      modelKey: 'image:x/y', downloadId: 'd2', modelId: 'image:apple/coreml', fileName: 'x.zip',
      quantization: '', modelType: 'image', status: 'running', bytesDownloaded: 1, totalBytes: 2,
      combinedTotalBytes: 2, progress: 0.5, createdAt: 1,
      metadataJson: JSON.stringify({
        imageModelName: 'SDXL', imageModelRepo: 'apple/coreml', imageModelSize: 2048,
        imageModelDownloadUrl: `https://huggingface.co/apple/coreml/resolve/main/compiled.zip?token=${SECRET_TOKEN}`,
      }),
    } as any);
    expect(image).toMatchObject({ fileName: 'SDXL', publisher: 'apple', host: 'huggingface.co' });
    expect(image?.downloadUrl).not.toContain(SECRET_TOKEN);
    expect(entrySource({
      modelKey: 'local', downloadId: 'd3', modelId: 'local-only', fileName: 'local.gguf', quantization: '',
      modelType: 'text', status: 'failed', bytesDownloaded: 0, totalBytes: 0, combinedTotalBytes: 0,
      progress: 0, createdAt: 1, metadataJson: '{broken',
    } as any)).toBeNull();
    expect(dependencySource({ label: 'Text encoder', role: 'encoder' })).toBeNull();
    const dep = dependencySource({
      label: 'Image decoder', role: 'decoder', fileName: 'vae.safetensors', sizeBytes: 50,
      downloadUrl: 'https://huggingface.co/org/img/resolve/main/vae.safetensors?token=secret',
      publisher: 'org',
    });
    expect(dep).toMatchObject({ role: 'decoder', fileName: 'vae.safetensors', host: 'huggingface.co', publisher: 'org' });
    expect(dep?.downloadUrl).not.toContain('secret');
    const unnamed = dependencySource({
      label: 'Text encoder', role: 'encoder',
      downloadUrl: 'https://huggingface.co/org/img/resolve/main/text_encoder/model.safetensors',
    });
    expect(unnamed?.fileName).toBe('model.safetensors');
  });
});

describe('browser download actions and pending state', () => {
  const publicSource = buildSourceInfo({
    modelId: 'org/model', fileName: 'model.gguf', sizeBytes: 100,
    downloadUrl: 'https://huggingface.co/org/model/resolve/main/model.gguf',
  });
  const gatedSource = buildSourceInfo({
    modelId: 'org/model', fileName: 'model.gguf', sizeBytes: 100, gated: true,
    downloadUrl: 'https://huggingface.co/org/model/resolve/main/model.gguf',
  });

  it('opens the public file for a public model and the publisher page for a gated one', () => {
    expect(browserOpenPlan(publicSource)).toEqual({
      url: 'https://huggingface.co/org/model/resolve/main/model.gguf', gated: false, note: '',
    });
    const gated = browserOpenPlan(gatedSource);
    expect(gated.gated).toBe(true);
    expect(gated.url).toBe('https://huggingface.co/org/model');
    expect(gated.note).toMatch(/Sign in/);
    expect(viewPageUrl(gatedSource)).toBe('https://huggingface.co/org/model');
    expect(copyLinkFor(gatedSource)).toBe('https://huggingface.co/org/model');
    expect(copyLinkFor(publicSource)).toBe('https://huggingface.co/org/model/resolve/main/model.gguf');
  });

  it('reports browser failures as a recoverable result with the copy hint', async () => {
    const open = jest.fn(async () => true);
    expect(await openInBrowser(publicSource.downloadUrl, open)).toEqual({ ok: true });
    expect(open).toHaveBeenCalledWith(publicSource.downloadUrl);

    const falseOpen = jest.fn(async () => false);
    expect(await openInBrowser(publicSource.downloadUrl, falseOpen)).toMatchObject({
      ok: false, message: expect.stringMatching(/Copy the public link/),
    });
    const failingOpen = jest.fn(async () => { throw new Error('no browser'); });
    expect(await openInBrowser(publicSource.downloadUrl, failingOpen)).toMatchObject({ ok: false });
    expect(await openInBrowser('not-a-link', open)).toMatchObject({
      ok: false, message: 'No public link is known for this file.',
    });
    expect(await openInBrowser('javascript:alert(1)', open)).toMatchObject({ ok: false });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('passes only the public link to the browser opener', async () => {
    const open = jest.fn(async () => true);
    await openInBrowser(`https://huggingface.co/org/model/resolve/main/model.gguf?token=${SECRET_TOKEN}`, open);
    expect(open).toHaveBeenCalledWith('https://huggingface.co/org/model/resolve/main/model.gguf');
    expect(JSON.stringify(open.mock.calls)).not.toContain(SECRET_TOKEN);
  });

  it('maps a source to a pending import and back', () => {
    const pending = pendingFromSource(gatedSource, 1234);
    expect(pending).toMatchObject({
      key: gatedSource.key, modelId: 'org/model', fileName: 'model.gguf', gated: true,
      sourceUrl: gatedSource.sourceUrl, createdAt: 1234,
    });
    expect(sourceFromPending(pending)).toMatchObject({
      key: gatedSource.key, downloadUrl: gatedSource.downloadUrl, pageUrl: gatedSource.pageUrl,
      gated: true, role: 'main',
    });
  });
});
