/** One Models hub (final candidate audit L24): tabs and actions shared by the screen, Settings search and tests. */
export type ModelHubTab = 'installed' | 'discover' | 'providers' | 'backup' | 'performance';

export interface ModelHubDestination { screen: string; params?: object }

export interface ModelHubAction {
  id: string;
  title: string;
  description: string;
  icon: string;
  destination: ModelHubDestination;
}

export interface ModelHubTabMeta {
  id: ModelHubTab;
  label: string;
  icon: string;
  title: string;
  description: string;
  actions: ModelHubAction[];
}

export const MODEL_HUB_TAB_IDS: ModelHubTab[] = ['installed', 'discover', 'providers', 'backup', 'performance'];

export const MODEL_HUB_TABS: ModelHubTabMeta[] = [
  {
    id: 'installed',
    label: 'Installed',
    icon: 'hard-drive',
    title: 'Installed models',
    description: 'Load, unload, test and manage the models stored on this device.',
    actions: [
      { id: 'installed-files', title: 'Files, storage and import', description: 'Import model files, choose storage, move models to an SD card, add vision, image and speech files', icon: 'package', destination: { screen: 'MyModels' } },
    ],
  },
  {
    id: 'discover',
    label: 'Discover',
    icon: 'download',
    title: 'Find a model to download',
    description: 'Browse models that fit this device, then download and load one.',
    actions: [
      { id: 'discover-text', title: 'Text models', description: 'Chat, writing, tools and coding models', icon: 'message-square', destination: { screen: 'Main', params: { screen: 'ModelsTab', params: { initialTab: 'text' } } } },
      { id: 'discover-image', title: 'Image models', description: 'Make and edit pictures on this device', icon: 'image', destination: { screen: 'Main', params: { screen: 'ModelsTab', params: { initialTab: 'image' } } } },
      { id: 'discover-voice', title: 'Voice models', description: 'Speak replies and clone voices where supported', icon: 'volume-2', destination: { screen: 'Main', params: { screen: 'ModelsTab', params: { initialTab: 'voice' } } } },
      { id: 'discover-transcription', title: 'Transcription models', description: 'Turn speech into text', icon: 'mic', destination: { screen: 'Main', params: { screen: 'ModelsTab', params: { initialTab: 'transcription' } } } },
    ],
  },
  {
    id: 'providers',
    label: 'Providers',
    icon: 'wifi',
    title: 'Remote providers',
    description: 'Use a model that runs on another computer, such as Ollama or LM Studio, or a remote server.',
    actions: [
      { id: 'providers-remote', title: 'Remote servers', description: 'Connect Ollama, LM Studio or a remote API server on your network', icon: 'server', destination: { screen: 'RemoteServers' } },
    ],
  },
  {
    id: 'backup',
    label: 'Failover & API keys',
    icon: 'repeat',
    title: 'Failover and API keys',
    description: 'Choose another remote server or API key pool when the active provider fails. This is not a chat or file backup.',
    actions: [
      { id: 'backup-servers', title: 'Backup servers', description: 'Open the full failover and API keys screen to add fallback remote servers and key pools (not chat or file backups)', icon: 'repeat', destination: { screen: 'BackupServers' } },
    ],
  },
  {
    id: 'performance',
    label: 'Performance',
    icon: 'sliders',
    title: 'Performance and advanced tuning',
    description: 'Advanced generation, context, GPU and speed settings. Most people can keep the defaults.',
    actions: [
      { id: 'performance-settings', title: 'Advanced model settings', description: 'System prompt, generation limits, context size, GPU and speed', icon: 'sliders', destination: { screen: 'ModelSettings' } },
      { id: 'performance-check', title: 'Troubleshooting and self-check', description: 'Check that models load and answer on this device', icon: 'activity', destination: { screen: 'SelfCheck' } },
    ],
  },
];

export function modelHubTab(id: string | null | undefined): ModelHubTabMeta {
  const found = MODEL_HUB_TABS.find((tab) => tab.id === id);
  return found ?? MODEL_HUB_TABS[0];
}

export function isModelHubTab(id: unknown): id is ModelHubTab {
  return typeof id === 'string' && MODEL_HUB_TAB_IDS.includes(id as ModelHubTab);
}
