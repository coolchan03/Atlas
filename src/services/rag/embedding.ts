import { logIgnored } from '../../utils/logIgnored';
import { initLlama, LlamaContext } from 'llama.rn';
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import logger from '../../utils/logger';
import { HTP_ENABLED } from '../../config/featureFlags';
import { hardwareService } from '../hardware';
import { modelResidencyManager } from '../modelResidency';

const EMBEDDING_MODEL_FILENAME = 'all-MiniLM-L6-v2-Q8_0.gguf';
const EMBEDDING_DIMENSION = 384;
const EMBEDDING_CTX_SIZE = 512;
/** About 3 characters per token leaves headroom inside the 512-token slot; longer text aborts the native model. */
export const MAX_EMBED_CHARS = 1200;
/** Keeps the start and end of a long text so a search for either still matches. */
export function clampForEmbedding(text: string): string {
  if (text.length <= MAX_EMBED_CHARS) return text;
  const half = Math.floor(MAX_EMBED_CHARS / 2);
  return `${text.slice(0, half)}\n${text.slice(text.length - half)}`;
}
/**
 * The slot is counted in tokens, and the character cut above guesses 3 characters a token. Figures and punctuation (a bank
 * statement, a table, code) run nearer one token a character, so 1,200 of them overflow the slot and abort the native model.
 * The text is measured with the model's own tokenizer and cut again until it fits under this many tokens.
 */
export const MAX_EMBED_TOKENS = 480;
type Tokenizer = { tokenize?: (text: string) => Promise<{ tokens?: unknown[] }> };
/** Cuts text until the embedding model's own tokenizer counts it under the slot. Falls back to a short cut if counting fails. */
export async function fitEmbeddingTokens(context: Tokenizer, text: string): Promise<string> {
  let fitted = clampForEmbedding(text);
  if (typeof context.tokenize !== 'function') return fitted;
  for (let tries = 0; tries < 4; tries++) {
    let count: number;
    try { count = (await context.tokenize(fitted))?.tokens?.length ?? 0; } catch { return fitted.slice(0, MAX_EMBED_TOKENS / 2); }
    if (count <= MAX_EMBED_TOKENS) return fitted;
    const keep = Math.max(1, Math.floor(fitted.length * (MAX_EMBED_TOKENS / count) * 0.9));
    const half = Math.ceil(keep / 2);
    fitted = keep >= fitted.length ? fitted.slice(0, fitted.length - 1) : `${fitted.slice(0, half)}\n${fitted.slice(fitted.length - (keep - half))}`;
  }
  return fitted.slice(0, MAX_EMBED_TOKENS / 2);
}
const EMBEDDING_PARALLEL = 2;
/** Residency key for the embedding model so it's accounted for in the RAM budget. */
const EMBEDDING_RESIDENT_KEY = 'embedding';
/** Approx resident footprint: ~25MB Q8 weights + working set + 512-ctx KV. */
const EMBEDDING_RESIDENT_MB = 110;
/** Bound the native init so a stalled load can't hold the global load lock. */
const EMBEDDING_LOAD_TIMEOUT_MS = 30000;
/** The NPU needs longer: DSP firmware load and the first weight repack take time. */
const EMBEDDING_NPU_LOAD_TIMEOUT_MS = 60000;

/**
 * Race `promise` against a timeout. On timeout the returned promise rejects so the
 * caller (and the global load lock it holds) is released; if the underlying promise
 * later resolves, `onOrphan` cleans up the now-orphaned result.
 */
function withTimeout<T>(promise: Promise<T>, opts: { ms: number; message: string; onOrphan: (v: T) => void }): Promise<T> {
  const { ms, message, onOrphan } = opts;
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([
    promise.then(v => { clearTimeout(timer); return v; }),
    timeout,
  ]).catch(err => {
    promise.then(onOrphan).catch(() => { /* underlying load failed too - nothing to clean up */ });
    throw err;
  });
}

function validateVector(vector:unknown):number[]{
  if(!Array.isArray(vector)||vector.length!==EMBEDDING_DIMENSION||!vector.every(v=>typeof v==='number'&&Number.isFinite(v)))throw new Error('Embedding engine returned an invalid vector.');
  return vector;
}

class EmbeddingService {
  private context: LlamaContext | null = null;
  private loading: Promise<void> | null = null;
  private operations:Promise<unknown>=Promise.resolve();
  private schedule<T>(fn:()=>Promise<T>):Promise<T>{
    const run=this.operations.then(fn);
    this.operations=run.catch(()=>undefined);
    return run;
  }

  async load(): Promise<void> {
    if (this.context) return;
    if (this.loading !== null) return this.loading;

    this.loading = this.doLoad();
    try {
      await this.loading;
    } finally {
      this.loading = null;
    }
  }

  /** True on an Android Snapdragon with the Hexagon NPU runtime and the feature on. */
  private async canUseEmbeddingNpu(): Promise<boolean> {
    if (Platform.OS !== 'android' || !HTP_ENABLED) return false;
    try { return (await hardwareService.getAccelerationCapability()).hasNpu; } catch { return false; }
  }

  private initEmbeddingContext(modelPath: string, useNpu: boolean): Promise<LlamaContext> {
    return withTimeout(
      initLlama({
        model: modelPath,
        embedding: true,
        n_gpu_layers: useNpu ? 99 : 0,
        ...(useNpu ? { devices: ['HTP*'] } : {}),
        // llama.rn divides the context between native parallel slots.
        n_ctx: EMBEDDING_CTX_SIZE*EMBEDDING_PARALLEL,
        n_batch: EMBEDDING_CTX_SIZE*EMBEDDING_PARALLEL,
        n_parallel: EMBEDDING_PARALLEL,
        n_threads: 2,
        use_mlock: false,
        use_mmap: true,
      } as any),
      {
        ms: useNpu ? EMBEDDING_NPU_LOAD_TIMEOUT_MS : EMBEDDING_LOAD_TIMEOUT_MS,
        message: useNpu ? 'Embedding model NPU load timed out' : 'Embedding model load timed out',
        onOrphan: (orphan) => { (orphan as LlamaContext)?.release?.().catch(logIgnored('orphan as LlamaContext)?.release?.()')); },
      },
    );
  }

  private async doLoad(): Promise<void> {
    const modelPath = await this.ensureModelCopied();
    logger.log('[Embedding] Loading embedding model…');
    // Load through the residency manager's global lock so this small RAG model
    // never initializes alongside another model load (the single load gateway).
    // The init is bounded by a timeout so a stalled native load (the
    // ThreadPool::startWorkers hang) releases the lock instead of wedging a
    // concurrent chat-model load and tripping the OS watchdog.
    this.context = await modelResidencyManager.runExclusive('load:embedding', async () => {
      let ctx: LlamaContext | null = null;
      if (await this.canUseEmbeddingNpu()) {
        try {
          ctx = await this.initEmbeddingContext(modelPath, true);
          logger.log('[Embedding] Loaded embedding model on the NPU (Hexagon)');
        } catch (error) {
          logger.warn('[Embedding] NPU embedding load failed; falling back to CPU:', error);
        }
      }
      if (!ctx) ctx = await this.initEmbeddingContext(modelPath, false);
      // Register WHILE still holding the global load lock, so the embedding model's
      // footprint counts against the RAM budget atomically with the load. Registering
      // after runExclusive returns left a window where the model was in RAM but absent
      // from the residents set — a concurrent chat-model load could then over-admit
      // against stale free-RAM and OOM. It loads on the tiny MiniLM context and can be
      // evicted as a last-resort sidecar; it never evicts the active generation model.
      modelResidencyManager.register(
        { key: EMBEDDING_RESIDENT_KEY, type: 'embedding', sizeMB: EMBEDDING_RESIDENT_MB },
        () => this.unload(),
      );
      return ctx;
    });
    logger.log('[Embedding] Model loaded successfully');
  }

  private async ensureModelCopied(): Promise<string> {
    const destPath = `${RNFS.DocumentDirectoryPath}/${EMBEDDING_MODEL_FILENAME}`;
    const exists = await RNFS.exists(destPath);
    if (!exists) {
      if (Platform.OS === 'android') {
        await RNFS.copyFileAssets(`models/${EMBEDDING_MODEL_FILENAME}`, destPath);
      } else {
        const bundlePath = `${RNFS.MainBundlePath}/${EMBEDDING_MODEL_FILENAME}`;
        await RNFS.copyFile(bundlePath, destPath);
      }
      logger.log('[Embedding] Copied embedding model to documents directory');
    }
    return destPath;
  }

  embed(text:string):Promise<number[]>{return this.schedule(()=>this.embedOne(text));}

  private async embedOne(text: string): Promise<number[]> {
    if (!this.context) throw new Error('Embedding model not loaded. Call load() first.');
    try {
      const result = await (this.context as any).embedding(await fitEmbeddingTokens(this.context as Tokenizer, text));
      // Never persist embedding values derived from private document content.
      logger.log(`[WIRE-EMBED] dimension ${result?.embedding?.length ?? 0}`);
      return validateVector(result.embedding);
    } catch (error: any) {
      const msg = error?.message || String(error) || '';
      logger.error('[Embedding] Native error during embedding:', msg);
      // Attempt recovery by reloading the embedding model
      if (msg.includes('ggml') || msg.includes('abort') || msg.includes('alloc') || msg.includes('OOM')) {
        try {
          await this.releaseContext();
        } catch (skippedError) { /* ignore cleanup errors */ logIgnored('embedding.ts line 140')(skippedError); }
        throw new Error(`Embedding failed (native error). Model has been unloaded for safety. (${msg})`);
      }
      throw error;
    }
  }

  embedBatch(texts:string[]):Promise<number[][]>{return this.schedule(()=>this.embedBatchNow(texts));}

  // Owns native parallel mode for its entire lifetime, including release on failure.
  private async embedBatchNow(texts:string[]):Promise<number[][]>{
    if(!texts.length)return [];
    const context=this.context;
    if(!context)throw new Error('Embedding model not loaded. Call load() first.');
    // Deduplicate within this request only (never persist private document strings or vectors).
    const fitted:string[]=[];
    for(const text of texts)fitted.push(await fitEmbeddingTokens(context as Tokenizer,text));
    const unique=[...new Set(fitted)];
    const parallel=context.parallel;
    const vectors:number[][]=[];
    if(unique.length>1&&typeof parallel?.enable==='function'&&typeof parallel?.embedding==='function'&&typeof parallel?.disable==='function'){
      try{
        await parallel.enable({n_parallel:EMBEDDING_PARALLEL,n_batch:EMBEDDING_CTX_SIZE*EMBEDDING_PARALLEL});
      }catch{
        // A build that cannot enable parallel mode can still use the ordinary API, if safely disabled.
        try{await parallel.disable();}catch(e){await this.releaseContext();throw e;}
        for(const text of unique)vectors.push(await this.embedOne(text));
        return fitted.map(text=>vectors[unique.indexOf(text)].slice());
      }
      try{
        for(let i=0;i<unique.length;i+=EMBEDDING_PARALLEL){
          const group=unique.slice(i,i+EMBEDDING_PARALLEL);
          const pending=Promise.all(group.map(async text=>{
            const request=await parallel.embedding(text);
            return validateVector((await request.promise).embedding);
          }));
          const queued=await withTimeout(pending,{ms:60000,message:'Native embedding batch timed out',onOrphan:()=>undefined});
          vectors.push(...queued);
        }
        await parallel.disable();
      }catch(error){
        try{await parallel.disable();}catch (skippedError) { /* release even if disabling fails */ logIgnored('embedding.ts line 179')(skippedError); }
        await this.releaseContext();throw error;
      }
    }else for(const text of unique)vectors.push(await this.embedOne(text));
    const byText=new Map(unique.map((text,i)=>[text,vectors[i]]));
    return fitted.map(text=>byText.get(text)!.slice());
  }

  unload():Promise<void>{return this.schedule(()=>this.releaseContext());}

  private async releaseContext(): Promise<void> {
    if (this.context) {
      try {
        await this.context.release();
      } catch (e) {
        logger.warn('[Embedding] Error releasing context (bridge may be torn down):', e);
      }
      this.context = null;
      // Stop counting against the RAM budget. Safe to call during eviction: the
      // residency manager's unload runs inside the held lock and release() only
      // mutates the map (it never re-acquires the lock), so there's no deadlock.
      modelResidencyManager.release(EMBEDDING_RESIDENT_KEY);
      logger.log('[Embedding] Model unloaded');
    }
  }

  isLoaded(): boolean {
    return this.context !== null;
  }

  getDimension(): number {
    return EMBEDDING_DIMENSION;
  }
}

export const embeddingService = new EmbeddingService();
