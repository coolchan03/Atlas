export interface QualityChecklistItem {
  id: string;
  group: string;
  label: string;
}

export const QUALITY_CHECKLIST_VERSION = '599.5';

export const QUALITY_CHECKLIST: QualityChecklistItem[] = [
  // NPU text
  { id: 'npu-text-q40', group: 'NPU text', label: 'Load a Q4_0 model on the NPU and check speed.' },
  { id: 'npu-text-q41', group: 'NPU text', label: 'Load a Q4_1 model on the NPU and check speed.' },
  { id: 'npu-text-q50', group: 'NPU text', label: 'Load a Q5_0 model on the NPU and check speed.' },
  { id: 'npu-text-q51', group: 'NPU text', label: 'Load a Q5_1 model on the NPU and check speed.' },
  { id: 'npu-text-q80', group: 'NPU text', label: 'Load a Q8_0 model on the NPU and check speed.' },
  { id: 'npu-text-iq4nl', group: 'NPU text', label: 'Load an IQ4_NL model on the NPU and check speed.' },
  { id: 'npu-text-mxfp4', group: 'NPU text', label: 'Load an MXFP4 model on the NPU and check speed.' },
  { id: 'npu-text-q10', group: 'NPU text', label: 'Load a Q1_0 model on the NPU and check speed.' },
  { id: 'npu-text-q20', group: 'NPU text', label: 'Load a Q2_0 model on the NPU and check speed.' },
  { id: 'npu-text-iq2xxs', group: 'NPU text', label: 'Load an IQ2_XXS model on the NPU and check speed.' },
  { id: 'npu-text-nvfp4', group: 'NPU text', label: 'Load an NVFP4 model on the NPU and check speed.' },
  { id: 'npu-text-f8', group: 'NPU text', label: 'Load an F8_E4M3 model on the NPU and check speed.' },
  { id: 'npu-text-kquant', group: 'NPU text', label: 'Load a Q4_K_M model on the NPU and check speed.' },
  { id: 'npu-text-badge', group: 'NPU text', label: 'Model badge shows NPU for an accepted format.' },
  { id: 'npu-text-refuse', group: 'NPU text', label: 'A refused format shows a clear message on NPU.' },
  { id: 'npu-text-fallback', group: 'NPU text', label: 'NPU failure falls back to CPU with a message.' },
  { id: 'npu-embed', group: 'NPU text', label: 'Built-in embedding model tries NPU first and falls back to CPU.' },

  // NPU image
  { id: 'img-sd15-download', group: 'NPU image', label: 'Download an SD 1.5 NPU pack for this phone.' },
  { id: 'img-sd15-generate', group: 'NPU image', label: 'Generate a 512 px image with an SD 1.5 NPU pack.' },
  { id: 'img-sd15-preview', group: 'NPU image', label: 'Preview steps show during SD 1.5 generation.' },
  { id: 'img-sdxl-download', group: 'NPU image', label: 'Download an SDXL NPU pack on a Gen 3 or newer phone.' },
  { id: 'img-sdxl-generate', group: 'NPU image', label: 'Generate a 1024 px image with an SDXL NPU pack.' },
  { id: 'img-sdxl-steps', group: 'NPU image', label: 'SDXL uses 28 steps by default.' },
  { id: 'img-sdxl-integrity', group: 'NPU image', label: 'A bad SDXL download is rejected by the integrity check.' },
  { id: 'img-cancel', group: 'NPU image', label: 'Cancel a running image generation.' },
  { id: 'img-lowram', group: 'NPU image', label: 'SDXL low-RAM staging works on a phone with tight memory.' },

  // NPU voice
  { id: 'voice-download-oute', group: 'NPU voice', label: 'Download OuteTTS 0.3 1B in the NPU voice card.' },
  { id: 'voice-download-qwen', group: 'NPU voice', label: 'Download Qwen3-TTS 0.6B in the NPU voice card.' },
  { id: 'voice-test-oute', group: 'NPU voice', label: 'Make a test phrase with OuteTTS on the NPU.' },
  { id: 'voice-test-qwen', group: 'NPU voice', label: 'Make a test phrase with Qwen3-TTS on the NPU.' },
  { id: 'voice-backend', group: 'NPU voice', label: 'The card shows which backend made the audio.' },
  { id: 'voice-fallback', group: 'NPU voice', label: 'NPU voice falls back to CPU if HTP fails.' },
  { id: 'voice-delete', group: 'NPU voice', label: 'Delete an NPU voice model and its files.' },
  { id: 'voice-main-unchanged', group: 'NPU voice', label: 'The main reading voice still works after NPU voice tests.' },

  // Chat
  { id: 'chat-send', group: 'Chat', label: 'Send a message and get a reply.' },
  { id: 'chat-stream', group: 'Chat', label: 'Streaming text shows while the model answers.' },
  { id: 'chat-cancel', group: 'Chat', label: 'Stop a reply in progress.' },
  { id: 'chat-attachment', group: 'Chat', label: 'Attach an image and ask about it.' },
  { id: 'chat-private', group: 'Chat', label: 'Private chat keeps data on the phone.' },

  // Models
  { id: 'models-text-list', group: 'Models', label: 'Text model list loads and scrolls.' },
  { id: 'models-image-list', group: 'Models', label: 'Image model list loads and scrolls.' },
  { id: 'models-voice-list', group: 'Models', label: 'Voice model list loads and scrolls.' },
  { id: 'models-download', group: 'Models', label: 'Download a model and resume after a pause.' },
  { id: 'models-delete', group: 'Models', label: 'Delete a downloaded model.' },
  { id: 'models-test', group: 'Models', label: 'Run Model Test on a text model.' },

  // Artifacts
  { id: 'artifacts-list', group: 'Artifacts', label: 'Artifacts list shows documents, images and books.' },
  { id: 'artifacts-filter', group: 'Artifacts', label: 'Images and Books filters work.' },
  { id: 'artifacts-search', group: 'Artifacts', label: 'Search finds image prompts and book titles.' },
  { id: 'artifacts-open-image', group: 'Artifacts', label: 'Open an image artifact in the viewer.' },
  { id: 'artifacts-open-book', group: 'Artifacts', label: 'Open a book artifact in its project.' },

  // Settings
  { id: 'settings-theme', group: 'Settings', label: 'Theme change applies across screens.' },
  { id: 'settings-backup', group: 'Settings', label: 'Backup and restore works.' },
  { id: 'settings-language', group: 'Settings', label: 'Language change applies.' },

  // Navigation
  { id: 'nav-tabs', group: 'Navigation', label: 'All bottom tabs open.' },
  { id: 'nav-back', group: 'Navigation', label: 'Back button works on every screen.' },
  { id: 'nav-deeplink', group: 'Navigation', label: 'A deep link opens the right screen.' },
];
