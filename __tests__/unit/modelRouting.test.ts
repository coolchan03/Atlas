import { applyLocalRoute, chooseTextModel, normalizeRouting, textRouteIntent } from '../../src/services/modelRouting';

const config = { enabled: true, quickModelId: 'fast', deepModelId: 'large', allowRemote: false };
const installed = ['fast', 'large', 'selected'];
it('routes only clear text requests to explicitly configured installed models', () => {
  expect(textRouteIntent('Please calculate the depreciation')).toBe('deep');
  expect(textRouteIntent('Define accrual')).toBe('quick');
  expect(textRouteIntent('Continue')).toBe('keep');
  expect(chooseTextModel(config, {text:'Please audit the books',currentId:'selected',installedIds:installed})).toBe('large');
  expect(chooseTextModel(config, {text:'Define accrual',currentId:'selected',installedIds:installed})).toBe('fast');
  expect(chooseTextModel(config, {text:'Define accrual',currentId:'fast',installedIds:installed})).toBeUndefined();
  expect(chooseTextModel(config, {text:'Define accrual',currentId:'selected',installedIds:['selected']})).toBeUndefined();
  expect(chooseTextModel({...config, enabled: false}, {text:'Define accrual',currentId:'selected',installedIds:installed})).toBeUndefined();
  expect(normalizeRouting({ enabled: 'yes', quickModelId: 123 })).toEqual({ enabled:false, quickModelId:null, deepModelId:null, allowRemote:false });
});

it('commits the route only after native readiness and a still-current request', async () => {
  const select = jest.fn();
  let current = true;
  expect(await applyLocalRoute({ load: async () => {}, stillCurrent: () => current, ready: () => true, select })).toBe('switched');
  expect(select).toHaveBeenCalledTimes(1);
  expect(await applyLocalRoute({ load: async () => { throw Error('memory'); }, stillCurrent: () => true, ready: () => false, select })).toBe('fallback');
  expect(await applyLocalRoute({ load: async () => { current = false; }, stillCurrent: () => current, ready: () => true, select })).toBe('cancelled');
  expect(select).toHaveBeenCalledTimes(1);
});
