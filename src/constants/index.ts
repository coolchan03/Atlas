export {
  MODEL_RECOMMENDATIONS,
  RECOMMENDED_MODELS,
  TRENDING_FAMILIES,
  TRENDING_MODEL_IDS,
  MODEL_ORGS,
  QUANTIZATION_INFO,
} from './models';
import { HUE } from '../design/hues';
import type { ShellyVariant } from '../assistant/ShellyArt';
import { SHELLY_SYSTEM_PROMPT } from '../assistant/shellyIdentity';

// External URLs
/** The GitHub repository whose releases hold Atlas updates and library packs. */
export const ATLAS_REPO = 'coolchan03/Atlas';

// Hugging Face API configuration
export const HF_API = {
  baseUrl: 'https://huggingface.co',
  apiUrl: 'https://huggingface.co/api',
  modelsEndpoint: '/models',
  searchParams: {
    filter: 'gguf',
    sort: 'downloads',
    direction: '-1',
    limit: 30,
  },
};

// Model credibility configuration
// LM Studio community - highest credibility for GGUF models
export const LMSTUDIO_AUTHORS = ['lmstudio-community', 'lmstudio-ai'];

// Official model creators - these are the original model authors
export const OFFICIAL_MODEL_AUTHORS: Record<string, string> = {
  'meta-llama': 'Meta',
  microsoft: 'Microsoft',
  google: 'Google',
  Qwen: 'Alibaba',
  mistralai: 'Mistral AI',
  HuggingFaceTB: 'Hugging Face',
  HuggingFaceH4: 'Hugging Face',
  bigscience: 'BigScience',
  EleutherAI: 'EleutherAI',
  tiiuae: 'TII UAE',
  stabilityai: 'Stability AI',
  databricks: 'Databricks',
  THUDM: 'Tsinghua University',
  'baichuan-inc': 'Baichuan',
  internlm: 'InternLM',
  '01-ai': '01.AI',
  'deepseek-ai': 'DeepSeek',
  CohereForAI: 'Cohere',
  allenai: 'Allen AI',
  nvidia: 'NVIDIA',
  apple: 'Apple',
};

// Verified quantizers - trusted community members who quantize models
export const VERIFIED_QUANTIZERS: Record<string, string> = {
  TheBloke: 'TheBloke',
  bartowski: 'bartowski',
  QuantFactory: 'QuantFactory',
  mradermacher: 'mradermacher',
  'second-state': 'Second State',
  MaziyarPanahi: 'Maziyar Panahi',
  Triangle104: 'Triangle104',
  unsloth: 'Unsloth',
  'ggml-org': 'GGML (HuggingFace)',
};

// Credibility level labels
export const CREDIBILITY_LABELS = {
  lmstudio: {
    label: 'LM Studio',
    description: 'Official LM Studio quantization - highest quality GGUF',
    color: HUE.cyan400, // cyan
  },
  official: {
    label: 'Official',
    description: 'From the original model creator',
    color: HUE.green500, // green
  },
  'verified-quantizer': {
    label: 'Verified',
    description: 'From a trusted quantization provider',
    color: HUE.violet400, // purple
  },
  community: {
    label: 'Community',
    description: 'Community contributed model',
    color: HUE.slate500, // gray
  },
};

// App configuration
export const APP_CONFIG = {
  modelStorageDir: 'models',
  whisperStorageDir: 'whisper-models',
  maxConcurrentDownloads: 1,
  defaultSystemPrompt: SHELLY_SYSTEM_PROMPT,
  streamingEnabled: true,
  maxContextLength: 4096, // Default context window; eliminates double-init on models that support ≥4096
};

// Onboarding slides: the first hello to Shelly, each with one of her poses.
export interface OnboardingSlide {
  id: string;
  keyword: string;
  title: string;
  description: string;
  variant: ShellyVariant;
}

export const ONBOARDING_SLIDES: OnboardingSlide[] = [
  {
    id: 'meet',
    keyword: 'MEET',
    title: 'Meet Shelly.\nYour Private Assistant.',
    description:
      'She lives on your device. Ask a question, plan a trip, write a letter or build an app. No account, no subscription, and no one else reading your chats.',
    variant: 'mascot',
  },
  {
    id: 'ask',
    keyword: 'ASK',
    title: 'Ask Anything.\nGet Real Answers.',
    description:
      'Shelly searches your files and the web, reads the pages and shows her sources. Every tool asks for your yes first.',
    variant: 'research',
  },
  {
    id: 'make',
    keyword: 'MAKE',
    title: 'Say It Simply.\nShelly Builds It.',
    description:
      'Tell her what you need. She plans big jobs, writes the code, runs the tests and fixes what fails. Small jobs start at once.',
    variant: 'coding',
  },
  {
    id: 'yours',
    keyword: 'YOURS',
    title: 'Yours.\nOn Your Device.',
    description:
      'Run models on your phone or connect your own server. Your chats, memories and files stay with you. Start a chat and meet Shelly.',
    variant: 'celebrate',
  },
];

// Fonts
export const FONTS = {
  mono: 'sans-serif', // was Menlo (never existed on Android)
  heading: 'serif', // Atlas look: book-style headings
  body: 'sans-serif',
};

// Typography Scale - Centralized font sizes and styles
export const TYPOGRAPHY = {
  // Display / Hero numbers
  display: {
    fontSize: 24,
    fontFamily: FONTS.heading,
    fontWeight: '400' as const,
    letterSpacing: -0.5,
  },

  // Headings
  h1: {
    fontSize: 25,
    fontFamily: FONTS.heading,
    fontWeight: '400' as const,
    letterSpacing: -0.5,
  },
  h2: {
    fontSize: 17,
    fontFamily: FONTS.heading,
    fontWeight: '400' as const,
    letterSpacing: -0.2,
  },
  h3: {
    fontSize: 14,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
    letterSpacing: -0.2,
  },

  // Body text
  body: {
    fontSize: 15,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
  },
  bodySmall: {
    fontSize: 13,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
  },

  // Labels (whispers)
  label: {
    fontSize: 11,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
    letterSpacing: 0.3,
  },
  labelSmall: {
    fontSize: 10,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
    letterSpacing: 0.3,
  },

  // Metadata / Details
  meta: {
    fontSize: 11,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
  },
  metaSmall: {
    fontSize: 10,
    fontFamily: FONTS.body,
    fontWeight: '400' as const,
  },
};


/**
 * Named type sizes in dp, used when a style sets one size with its own colour or layout (TYPOGRAPHY holds full text
 * styles). The step names follow the visual hierarchy: micro for tiny badges up to display5xl for big readouts.
 */
export const FONT_SIZE = {
  micro: 9,
  tiny: 10,
  caption: 11,
  small: 12,
  compact: 13,
  body: 14,
  bodyLarge: 15,
  subtitle: 16,
  section: 17,
  title: 18,
  heading: 20,
  display: 22,
  displayLg: 24,
  displayXl: 28,
  display2xl: 36,
  display3xl: 48,
  display4xl: 64,
  display5xl: 84,
} as const;

// Spacing Scale - Consistent whitespace
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};
