import { decidePreStage, type PreStageConditions, type PreStageInstalled } from '../../../src/services/modelPreStaging';

const installed: PreStageInstalled = { byKind: { vision: ['vision-a'], speech: ['speech-a'], text: ['text-a'] }, loadedModelId: 'text-a' };
const ok: PreStageConditions = { enabled: true, freeRamGB: 6, requiredGBByModel: { 'vision-a': 2, 'speech-a': 1 }, batteryPercent: 80, charging: false };

describe('model pre-staging decision', () => {
  it('stages the vision model when the camera tab opens', () => {
    expect(decidePreStage('cameraTabOpened', installed, ok)).toEqual({ action: 'stage', modelId: 'vision-a', kind: 'vision' });
  });
  it('skips when off, when no model is installed, or when it is already loaded', () => {
    expect(decidePreStage('cameraTabOpened', installed, { ...ok, enabled: false })).toEqual({ action: 'skip', reason: 'disabled' });
    expect(decidePreStage('cameraTabOpened', { byKind: {} }, ok)).toEqual({ action: 'skip', reason: 'no-model' });
    expect(decidePreStage('chatOpened', installed, ok)).toEqual({ action: 'skip', reason: 'already-loaded' });
  });
  it('skips on low memory, unknown size, or low battery unless charging', () => {
    expect(decidePreStage('cameraTabOpened', installed, { ...ok, freeRamGB: 1 })).toEqual({ action: 'skip', reason: 'low-memory' });
    expect(decidePreStage('headphonesPlugged', { byKind: { speech: ['x'] } }, ok)).toEqual({ action: 'skip', reason: 'unknown-size' });
    expect(decidePreStage('cameraTabOpened', installed, { ...ok, batteryPercent: 10 })).toEqual({ action: 'skip', reason: 'low-battery' });
    expect(decidePreStage('cameraTabOpened', installed, { ...ok, batteryPercent: 10, charging: true }).action).toBe('stage');
  });
});
