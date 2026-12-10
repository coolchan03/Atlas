import { chooseJobRoute, type RoutingConfig } from '../../src/services/modelRouting';

const config: RoutingConfig = { enabled: true, quickModelId: 'small', deepModelId: null, allowRemote: false };
const base = { currentId: 'small', installedIds: ['small'], remoteId: 'hosted-large' };

describe('model routing for jobs', () => {
  it('a long job with remote disallowed never calls remote', () => {
    expect(chooseJobRoute({ ...base, job: 'long', config })).toEqual({ kind: 'keep' });
    expect(chooseJobRoute({ ...base, job: 'long', config: { ...config, deepModelId: 'large' }, installedIds: ['small', 'large'] })).toEqual({ kind: 'local', modelId: 'large' });
  });

  it('a long job goes to the hosted model only when the person allowed it', () => {
    expect(chooseJobRoute({ ...base, job: 'long', config: { ...config, allowRemote: true } })).toEqual({ kind: 'remote', modelId: 'hosted-large' });
  });

  it('a short private task stays on the phone', () => {
    const quick = { ...config, quickModelId: 'tiny', allowRemote: true };
    expect(chooseJobRoute({ ...base, job: 'short', config: quick, installedIds: ['small', 'tiny'] })).toEqual({ kind: 'local', modelId: 'tiny' });
    expect(chooseJobRoute({ ...base, job: 'short', config: quick, installedIds: ['small'] })).toEqual({ kind: 'keep' });
  });
});
