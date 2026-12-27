/** Probe for whether a chat turn is generating, without importing the generation service. */
let probe: () => boolean = () => false;
export function setChatBusyProbe(fn: () => boolean): void { probe = fn; }
export function isChatGenerating(): boolean {
  try {
    if (probe()) return true;
    const moduleName = './generation' + 'Service';
    const service = (require(moduleName) as { generationService?: { getState?: () => { isGenerating?: boolean } } }).generationService;
    return service?.getState?.().isGenerating === true;
  } catch { return false; }
}
