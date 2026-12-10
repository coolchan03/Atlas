import { useModelRouting } from '../../src/stores/modelRoutingStore';
import { chooseTextModel } from '../../src/services/modelRouting';

it('uses persisted user choices and does not download missing models', () => {
  useModelRouting.setState({ enabled: false, quickModelId: null, deepModelId: null });
  useModelRouting.getState().setRouting({ enabled: true, quickModelId: 'a', deepModelId: 'b' });
  expect(chooseTextModel(useModelRouting.getState(), {text:'Audit these transactions',currentId:'a',installedIds:['a','b']})).toBe('b');
  expect(chooseTextModel(useModelRouting.getState(), {text:'Audit these transactions',currentId:'a',installedIds:['a']})).toBeUndefined();
  useModelRouting.getState().setRouting({ enabled: false });
  expect(chooseTextModel(useModelRouting.getState(), {text:'Audit these transactions',currentId:'a',installedIds:['a','b']})).toBeUndefined();
});
