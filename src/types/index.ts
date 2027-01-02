import type { PracticeWorkspace } from '../practice/types';

// Checkpoint types live in the leaf type module so configuration and stores do not cycle.
export interface Checkpoint<T> { id: string; at: number; settings: T }
export interface AgentCheckpointSettings {
  name: string; description: string; systemPrompt: string; lessons?: string; temperature?: number; topP?: number; maxTokens?: number; repeatPenalty?: number; contextLength?: number; modelId?: string; voiceProfileId?: string; enabledTools?: string[]; consultable?: boolean; projectId?: string; skills?: string[];
}
export type AgentCheckpoint = Checkpoint<AgentCheckpointSettings>;
export type ProjectCheckpointSettings = Pick<Project, 'name' | 'description' | 'systemPrompt' | 'defaultAgentId' | 'answerLength' | 'chatOverrides' | 'citeBooks' | 'verifiedAnswers' | 'sourceRules' | 'sourceGuide' | 'profileId' | 'customProfile' | 'allowLearningActivities'>;
export type ProjectCheckpoint = Checkpoint<ProjectCheckpointSettings>;

// Model source and credibility types
export type ModelSource = 'lmstudio' | 'official' | 'verified-quantizer' | 'community';

export interface ModelCredibility {
  source: ModelSource;
  isOfficial: boolean;        // From the original model creator (Meta, Microsoft, etc.)
  isVerifiedQuantizer: boolean; // From trusted quantization providers (LM Studio, TheBloke, etc.)
  verifiedBy?: string;        // Who verified this (e.g., "LM Studio", "Original Author")
}
// Model-related types
export interface ModelInfo {
  id: string;
  name: string;
  author: string;
  description: string;
  downloads: number;
  likes: number;
  tags: string[];
  lastModified: string;
  files: ModelFile[];
  credibility?: ModelCredibility;
  modelType?: 'text' | 'vision' | 'code';
  paramCount?: number;
  minRamGB?: number; gated?: boolean | string; // Hugging Face gated flag: the file needs a publisher sign-in.
}
export interface ModelFile {
  name: string;
  size: number;
  quantization: string;
  downloadUrl: string;
  sha256?: string;
  // Multi-shard GGUF: every shard path in order (name is the first shard, the one llama.cpp loads).
  shards?: Array<{ name: string; size: number; downloadUrl: string }>;
  // Companion mmproj for vision models
  mmProjFile?: {
    name: string;
    size: number;
    downloadUrl: string;
    sha256?: string;
  };
  // LiteRT-specific: whether this .litertlm file supports vision input. Used by
  // buildDownloadedModel to set liteRTVision on the resulting DownloadedModel.
  // Unset for non-LiteRT files and for LiteRT files imported locally where the
  // capability is unknown.
  liteRTVision?: boolean;
  // LiteRT-specific: whether this .litertlm file accepts audio input directly
  // (e.g. Gemma 4 E2B/E4B). Same plumbing as liteRTVision.
  liteRTAudio?: boolean;
}

export type ModelEngine = 'llama' | 'litert';

interface DownloadedModelBase {
  /** Atlas: 'sd' when the user moved the model to the SD card. */
  storage?: 'sd';
  id: string;
  name: string;
  author: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  quantization: string;
  downloadedAt: string;
  credibility?: ModelCredibility;
}

export interface LlamaDownloadedModel extends DownloadedModelBase {
  engine: 'llama';
  isVisionModel?: boolean;
  mmProjPath?: string;
  mmProjFileName?: string;
  mmProjFileSize?: number;
  /** Atlas: the other shards of a multi-shard GGUF, stored beside the model file (filePath is the first shard). */
  shardFileNames?: string[];
  /** Atlas: the user attached this vision file themselves (keep it even if the names don't match). */
  mmProjManual?: boolean;
  /** Atlas: an MTP (multi-token prediction / draft) file the user attached; the engine drafts tokens with it to speed up replies. */
  draftPath?: string;
  draftFileName?: string;
  draftFileSize?: number;
  /** Atlas: the model file has MTP layers built in (a hybrid MTP GGUF), so no separate MTP file is needed. */
  embeddedMtp?: boolean;
  /** Atlas: the picture file stays attached but is not started (text-only run, no projector memory). */
  mmProjDisabled?: boolean;
  /** Atlas: the MTP draft file stays attached but is not started. */
  draftDisabled?: boolean;
  /** Atlas: the user removed the picture file from this model; the folder scan must not attach it again. */
  mmProjDetached?: boolean;
  /** Atlas: same for the MTP draft file. */
  draftDetached?: boolean;
  /** Atlas: the picture file that was detached, kept so it can come back on when a picture needs it. */
  detachedVision?: ArchivedAttachment;
  /** Atlas: attachments set aside for later. The files stay on the phone; the model does not use them. */
  archivedAttachments?: { vision?: ArchivedAttachment; draft?: ArchivedAttachment };
}

/** A picture (mmproj) or MTP file that is kept on the phone but not attached to its model. */
export interface ArchivedAttachment {
  path: string;
  fileName: string;
  fileSize?: number;
  archivedAt: string;
}

export interface LiteRTDownloadedModel extends DownloadedModelBase {
  engine: 'litert';
  liteRTVision: boolean;
  // Whether this model accepts audio input directly (no Whisper STT needed).
  // Optional: absent for locally-imported models where capability is unknown.
  liteRTAudio?: boolean;
}

export type DownloadedModel = LlamaDownloadedModel | LiteRTDownloadedModel;

export function isLiteRTModel(m: DownloadedModel): m is LiteRTDownloadedModel {
  return m.engine === 'litert';
}
export interface PersistedDownloadInfo {
  modelId: string;
  fileName: string;
  quantization: string;
  author: string;
  totalBytes: number;
  mainFileSize?: number;
  mmProjFileName?: string;
  mmProjFileSize?: number;
  mmProjLocalPath?: string | null;
  mmProjDownloadId?: string;
  // Image model metadata (for restoring downloads after app kill)
  imageModelName?: string;
  imageModelDescription?: string;
  imageModelSize?: number;
  imageModelStyle?: string;
  imageModelBackend?: string;
  imageModelRepo?: string;
  imageDownloadType?: 'zip' | 'multifile';
}
export interface DownloadProgress {
  downloadId?: string;
  modelId: string;
  fileName: string;
  bytesDownloaded: number;
  totalBytes: number;
  progress: number;
}

// SoC detection types
export type SoCVendor = 'qualcomm' | 'mediatek' | 'exynos' | 'tensor' | 'apple' | 'unknown';
export interface SoCInfo {
  vendor: SoCVendor;
  hasNPU: boolean;
  qnnVariant?: '8gen2' | '8gen1' | 'min'; qnnSdxlCapable?: boolean;
  appleChip?: 'A14' | 'A15' | 'A16' | 'A17Pro' | 'A18';
}
export interface ImageModelRecommendation {
  recommendedBackend: 'qnn' | 'mnn' | 'coreml' | 'sdcpp' | 'all';
  qnnVariant?: '8gen2' | '8gen1' | 'min'; qnnSdxl?: boolean;
  /** Substrings matched against model name to identify recommended models */
  recommendedModels?: string[];
  bannerText: string;
  warning?: string;
  compatibleBackends: Array<'mnn' | 'qnn' | 'coreml'>;
}

// Hardware-related types
export interface DeviceInfo {
  totalMemory: number;
  usedMemory: number;
  availableMemory: number;
  deviceModel: string;
  systemName: string;
  systemVersion: string;
  isEmulator: boolean;
}
export interface ModelRecommendation {
  maxParameters: number;
  recommendedQuantization: string;
  recommendedModels: string[];
  warning?: string;
}

// Media attachment types
export interface MediaAttachment {
  id: string;
  type: 'image' | 'document' | 'audio';
  uri: string;
  mimeType?: string;
  width?: number;
  height?: number;
  fileName?: string;
  textContent?: string; // documents: extracted text
  fileSize?: number; // documents: file size in bytes
  audioFormat?: 'wav' | 'mp3'; // audio attachments: format for model input
  audioDurationSeconds?: number; // audio attachments: recorded duration in seconds
}

// Generation metadata - details about how a message was generated
export interface GenerationMeta {
  /** Which learned lessons the reply was written with (General, and the matching expert). */
  lessonsUsed?: string[];
  /** Project-document excerpts the reply was written from, numbered 1 to n as the model saw them. */
  sources?: Array<{ title: string; quote: string; file?: { path: string; name: string; size: number }; ignored?: number }>;
  sourceAudit?: string;
  /** The tool calls of this turn and how each one ended, for the "Why this answer" receipt. */
  toolsUsed?: Array<{ name: string; status: 'ok' | 'error' | 'empty'; summary: string }>;
  /** The undo run id for the file changes made by this reply, so the whole run can be taken back at once. */
  undoRun?: string;
  /** Whether GPU was used for inference */
  gpu: boolean;
  /** GPU backend name (e.g., 'Metal', 'CPU') */
  gpuBackend?: string;
  /** Number of GPU layers offloaded */
  gpuLayers?: number;
  /** Model name used for generation */
  modelName?: string;
  /** Tokens per second — overall including prefill (text generation only) */
  tokensPerSecond?: number;
  /** Tokens per second — decode only, excluding prefill (text generation only) */
  decodeTokensPerSecond?: number;
  /** Tokens per second — prefill/prompt processing speed (LiteRT only) */
  prefillTokensPerSecond?: number;
  /** Time to first token in SECONDS (text generation only) */
  timeToFirstToken?: number;
  /** Token count (text generation only) */
  tokenCount?: number;
  /** Model load/init time in seconds */
  modelLoadTimeSeconds?: number;
  /** Image generation steps */
  steps?: number;
  /** Image guidance scale */
  guidanceScale?: number;
  /** Image resolution */
  resolution?: string;
  cacheType?: string; // KV cache quantization type
  /** Tool names sent to the model for this turn (built-in + routed MCP/ext tools). */
  routedToolNames?: string[];
  /** True when the reply was cut off at the n_predict cap without an EOS token (B15). */
  truncated?: boolean;
}

// Chat-related types
export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  /** Reasoning/thinking content parsed by llama.rn (separate from response content) */
  reasoningContent?: string;
  timestamp: number;
  isStreaming?: boolean;
  isThinking?: boolean;
  /** Indicates this is a system info message (model loaded/unloaded, etc.) */
  isSystemInfo?: boolean;
  attachments?: MediaAttachment[];
  /** Generation duration in milliseconds */
  generationTimeMs?: number;
  /** Metadata about how the message was generated */
  generationMeta?: GenerationMeta;
  longRunEntry?: string; // Stable result identity for recovery and retries.
  /** Tool call ID (for tool result messages) */
  toolCallId?: string;
  /** Tool calls made by the assistant */
  toolCalls?: Array<{ id?: string; name: string; arguments: string }>;
  /** Tool name (for tool result messages) */
  toolName?: string;
  /** True when this assistant message was generated while interfaceMode === 'audio' */
  isAudioModeMessage?: boolean;
  /** Audio-mode message payload (saved voice note / synthesized clip): the on-disk audio
   *  file path, a precomputed waveform envelope, and the clip duration. Read by the voice
   *  audio UI (MessageAudioMode / AudioMessageBubble) and set by the TTS save path.
   *  Optional — only audio-mode messages carry them. (Distinct from the same-named field
   *  on MediaAttachment above, which describes an inbound audio attachment.) */
  audioPath?: string;
  waveformData?: number[];
  audioDurationSeconds?: number;
}
export type ConversationKind = 'chat' | 'coding' | 'agent';
export interface Conversation {
  id: string;
  /** Source of a selected imported transcript, not an Atlas inference model. */
  importOrigin?: 'chatgpt' | 'claude' | 'gemini';
  title: string;
  /** True while the title is only the start of the first message (not renamed by the person, not named by the AI yet): the AI may name it. */
  titleAuto?: boolean;
  modelId: string;
  messages: Message[];
  createdAt: string;
  updatedAt: string;
  projectId?: string;
  /** What the chat is for. Absent or 'chat' is a normal chat; 'coding' sends every message as a coding task on its project. */
  kind?: ConversationKind;
  compactionSummary?: string;
  compactionCutoffMessageId?: string;
  /** The original turn from which an independent text branch was created. */
  branchOrigin?: { conversationId: string; messageId: string; copiedMessageId: string; role: 'user' | 'assistant' };
  /** Atlas private chat: never written to storage, gone when the app closes. */
  isPrivate?: boolean;
  /** A limit set on this chat alone ("/draft-only"); it can only narrow the project's tool preset. */
  toolPreset?: import('../projects/toolPreset').ToolPreset;
  internal?: boolean; // saved channel or Telegram history chat (not started by the person): session hooks stay off
  isArchived?: boolean; isPinned?: boolean;
  agentId?: string | null;
  /** Writing chats only. 'brainstorm' (the default) lets older turns be compressed into organized story notes; 'draft' keeps the chapter text whole. */
  storyMode?: 'brainstorm' | 'draft';
  /** Present only on an individually protected conversation; a salted PIN verifier. */
  pinVerifier?: string;
  /** The protected conversation body, encrypted with this chat's own Keystore key. */
  protectedBlob?: string;
  /** Atlas: extra instructions just for this chat (added under the agent and project instructions). */
  instructions?: string;
  /** Basic per-chat style. Explicit agent style rules have precedence. */
  tonePreset?: import('../services/chatTone').ChatTonePreset;
  /** Override the per-agent voice on this specific chat. */
  voiceProfileId?: string;
  /** Atlas: tools chosen for this chat only; unset = the agent's (or app's) default tools. */
  enabledTools?: string[];
  teamId?: string; // set for a chat with a team (teams/teamChat): messages go to every member
  /** Agent mode: the assistant may work this computer like a person (screen, commands, browser, files, code), step by step. */
  agentMode?: boolean;
  syncConflictOrigin?: import('./syncConflict').SyncConflictOrigin;
}
// Hugging Face API types
export interface HFModelSearchResult {
  _id: string;
  id: string;
  modelId: string;
  author: string;
  sha: string;
  lastModified: string;
  private: boolean;
  disabled: boolean;
  gated: boolean | string;
  downloads: number;
  likes: number;
  tags: string[];
  cardData?: {
    license?: string;
    language?: string[];
    pipeline_tag?: string;
  };
  siblings?: HFModelFile[];
}

interface HFModelFile {
  rfilename: string;
  size?: number;
  blobId?: string;
  lfs?: {
    size: number;
    sha256: string;
    pointerSize: number;
  };
}
export interface ONNXImageModel {
  id: string;
  name: string;
  description: string;
  modelPath: string;
  downloadedAt: string;
  size: number;
  style?: string;
  backend?: 'mnn' | 'qnn' | 'coreml' | 'sdcpp';
  nativeImageFamily?: 'sd15' | 'sdxl' | 'flux' | 'z_image' | 'anima' | 'chroma' | 'auraflow' | 'unknown';
  nativeImageVariant?: 'base' | 'turbo';
  supportFiles?: Array<{ kind: 'lora' | 'vae' | 'clip_l' | 't5xxl' | 'llm' | 'upscaler' | 'config'; name: string; path: string; size: number; enabled: boolean; strength: number }>;
  attentionVariant?: 'split_einsum' | 'original';
}

// NOTE: the authoritative ImageGenerationState lives in
// services/imageGenerationService.ts (phase-derived) and is re-exported from
// services/index.ts. The duplicate that used to sit here was imported by nobody
// (every consumer takes the service's version) — removed to kill the drift risk.

export type ImageGenerationMode = 'auto' | 'manual';
export type AutoDetectMethod = 'pattern' | 'llm';
export type CacheType = 'f16' | 'q8_0' | 'q4_0';
export type InferenceBackend = 'auto' | 'cpu' | 'opencl' | 'vulkan' | 'htp' | 'metal';
export type LiteRTBackend = 'cpu' | 'gpu' | 'npu';
export const INFERENCE_BACKENDS = {
  AUTO: 'auto' as InferenceBackend,
  CPU: 'cpu' as InferenceBackend,
  OPENCL: 'opencl' as InferenceBackend,
  VULKAN: 'vulkan' as InferenceBackend,
  HTP: 'htp' as InferenceBackend,
  METAL: 'metal' as InferenceBackend,
} as const;
/** 'auto' = smart detect, 'force' = always generate image, 'disabled' = never */
export type ImageModeState = 'auto' | 'force' | 'disabled';
export interface GeneratedImage {
  id: string;
  prompt: string;
  negativePrompt?: string;
  imagePath: string;
  width: number;
  height: number;
  steps: number;
  seed: number;
  modelId: string;
  createdAt: string;
  conversationId?: string;
}
export interface ImageGenerationParams {
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  guidanceScale?: number;
  seed?: number;
  useOpenCL?: boolean;
  /** Imported (sd.cpp) checkpoints: which engine runs the diffusion. */
  computeBackend?: 'vulkan' | 'opencl' | 'cpu';
}
export interface ImageGenerationProgress {
  step: number;
  totalSteps: number;
  progress: number;
}
export interface Project {
  syncConflictOrigin?: import('./syncConflict').SyncConflictOrigin;
  /** The project this one is inside (a folder), when it is inside one. */
  parentId?: string;
  /** Whether this project's documents may be searched from its descendant projects. */
  shareDocumentsWithChildren?: boolean;
  /** Whether the parent folder may use this project's files and chats in folder-level writing actions. */
  shareContentWithParent?: boolean;
  /** The agent new chats in this project start with (a chat can still pick another). */
  defaultAgentId?: string;
  /** 'short' keeps answers in this project's chats brief (a token cap); anything else leaves the length to the agent. */
  answerLength?: 'short' | 'normal';
  chatOverrides?: import('../projects/projectChatOverrides').ProjectChatOverrides; // overrides the normal chat settings in this project
  /** Which tools chats in this project may use: read only, draft only, or all with approval. Omitted = act with approval. */
  toolPreset?: import('../projects/toolPreset').ToolPreset;
  /** Answers from this project's books quote the passage and name the document, and say when something is not in the books. */
  citeBooks?: boolean;
  /** Ask for source-only answers and report citation coverage, not a proof of accuracy. */
  verifiedAnswers?: boolean;
  configurationHistory?: ProjectCheckpoint[];
  /** The person's own rules for reading this project's documents (which source wins, what binds), replacing the built-in order of authority. */
  sourceRules?: string;
  /** How to use each document, in the person's own words (take only the general rules of one, all of another, one is the newest). Code reads which document each sentence names; see standards/guide.ts. */
  sourceGuide?: string;
  /** Which source profile weighs this project's documents: 'auto' (tax when it holds tax material), 'federal-tax', a built-in field, or 'custom'. */
  profileId?: string;
  /** The person's own profile, written as lines (see standards/profiles.ts parseProfile), used when profileId is 'custom'. */
  customProfile?: string;
  /** Research libraries (large read-only collections that arrive pre-indexed) this project searches; see services/researchLibrary. */
  researchLibraryIds?: string[];
  /** Archived projects stay out of the current list until shown; iconName is the chosen Feather icon (projects/projectIcons). */
  isPinned?: boolean; isArchived?: boolean; iconName?: string; iconImage?: string;
  /** The GitHub repo (owner/name) this project stands for. Set on the project inside the GitHub folder, one per saved repo. */
  githubRepo?: string;
  /** The GitHub folder: it holds one project per saved repo, kept in step with the saved list (see services/github/githubProjects.ts). */
  githubFolder?: boolean;
  /** Present only on explicitly protected projects; a salted PIN verifier. */
  pinVerifier?: string;
  /** Encrypted project metadata. Its knowledge-base documents live in an encrypted vault file (protectedProjectVault). */
  protectedBlob?: string;
  /** Optional project-level permission flags; omitted means ask before suggesting or generating. */
  allowLearningActivities?: boolean;
  /** Legacy flags retained only for reading older project records. */
  allowGames?: boolean;
  allowQuizzes?: boolean;
  allowPodcasts?: boolean;
  /** A built-in course shown on the project page (the Learn a language project). */
  course?: 'language';
  /** What the project is for (school, work...): sets its starting instructions and quick starts. Omitted = general. */
  kind?: import('../projects/projectTypes').ProjectKind;
  /** Structured lead, client and practice data. Project encryption includes this field. */
  practiceWorkspace?: PracticeWorkspace;
  /** Saved Business team Roundtables. Stored with the project so PIN protection and export scope apply. */
  businessRoundtables?: import('../roundtable/engine').Session[];
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  icon?: string;
  createdAt: string;
  updatedAt: string;
}
export interface DebugInfo {
  systemPrompt: string;
  originalMessageCount: number;
  managedMessageCount: number;
  truncatedCount: number;
  formattedPrompt: string; estimatedTokens: number;
  maxContextLength: number; contextUsagePercent: number;
}
// Background download types live in ./backgroundDownload.
export * from './backgroundDownload';
// Remote server types
export type { RemoteServer, RemoteModel, ServerTestResult } from './remoteServer';
