import { AppRegistry } from 'react-native-web';
import './native';
import { boot } from './boot';
import { registerServiceWorker } from './pwa/register';
import { startBanner } from './pwa/banner';
import { listenForOpenedFiles } from './host/openFile';
import { installUpdater } from './updater';
import { showFatal, watchStartup } from './fatal';

declare const __ATLAS_VERSION__: string;

async function start() {
  // Plain web builds have no host to report the version, so use the package version built in by Vite.
  if (!(globalThis as any).__ATLAS_VERSION__) (globalThis as any).__ATLAS_VERSION__ = __ATLAS_VERSION__;
  installUpdater();
  await boot();
  // WebGPU models join the Models list (see engines/llm/webgpuCatalog.ts); must be set before the app's modules load.
  // Optional: a device whose GPU reports odd things must still open the app, just without the extra models.
  if ((navigator as any).gpu) {
    try {
      const cat = await import('./engines/llm/webgpuCatalog');
      await cat.adaptToAdapter().catch(() => undefined);
      (globalThis as any).__ATLAS_EXTRA_MODELS__ = cat.recommendedEntries();
      cat.installHfInterceptor();
    } catch (e) { console.warn('[start] WebGPU model list skipped', e); }
  }
  // The Windows app with its image engine: the Models > Image list offers stable-diffusion.cpp checkpoints (see native/imageCatalog.ts).
  if ((globalThis as any).atlasHost?.image?.available) {
    try {
      const cat = await import('./native/imageCatalog');
      (globalThis as any).__ATLAS_IMAGE_CATALOG__ = cat.imageCatalog;
      (globalThis as any).__ATLAS_IMAGE_RECOMMENDATION__ = cat.imageRecommendation;
      (globalThis as any).__ATLAS_IMAGE_CPU_FALLBACK__ = true; // see appStore.ts: a PC with no usable GPU still makes pictures, on the CPU
    } catch (e) { console.warn('[start] image model list skipped', e); }
  }
  // The Windows app with its voice server bridge: Settings gets a Cloned voices section (see engines/tts/ClonedVoicesPanel.tsx).
  if ((globalThis as any).atlasHost?.voice) {
    try {
      const [{ registerSlot, SLOTS }, panel] = await Promise.all([import('../../src/bootstrap/slotRegistry'), import('./engines/tts/ClonedVoicesPanel')]);
      panel.registerClonedVoicesPanel((c) => registerSlot(SLOTS.settingsClonedVoices, c));
    } catch (e) { console.warn('[start] cloned voices section skipped', e); }
  }
  // The chosen font and text size: the web build has no React Native modules to patch, so its Text is handed the wrapper.
  try {
    const [{ withTextAppearance }, { Text, TextInput }, { setTextImpl }] = await Promise.all([import('../../src/theme/globalText'), import('react-native-web'), import('./shims/text')]);
    setTextImpl(withTextAppearance(Text as any), withTextAppearance(TextInput as any));
  } catch (e) { console.warn('[start] font choice unavailable', e); }
  const { default: App } = await import('../../App');
  if (import.meta.env.VITE_ATLAS_WALK === '1') {
    // Screen walk builds only (VITE_ATLAS_WALK=1): lets a browser test open any screen by name and put a reply in a chat. Normal builds leave this out.
    (globalThis as any).__atlasNav = (await import('../../src/utils/navigationRef')).navigationRef;
    (globalThis as any).__atlasChat = (await import('../../src/stores/chatStore')).useChatStore;
  }
  AppRegistry.registerComponent('Atlas', () => App);
  AppRegistry.runApplication('Atlas', { rootTag: document.getElementById('root')! });
  document.getElementById('boot')?.remove();
  void registerServiceWorker();
  startBanner();
  listenForOpenedFiles();
}
watchStartup();
start().catch(showFatal);
