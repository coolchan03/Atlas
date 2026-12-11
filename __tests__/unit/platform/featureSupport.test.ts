/** Each build hides the screens it cannot run, from one list, and Android hides nothing. */
import { isScreenShown, shownOnly, supportLevel } from '../../../src/platform/featureSupport';
import { listDestinations } from '../../../src/search/searchIndex';

describe('feature support by build', () => {
  it('shows everything on Android', () => {
    for (const s of ['VoiceLab', 'MetalDetector', 'Pedometer', 'StormWatch', 'Compass']) expect(isScreenShown(s, 'android')).toBe(true);
  });
  it('removes sensor tools a desktop does not have on Windows, keeps the microphone ones', () => {
    for (const s of ['MetalDetector', 'Compass', 'Pedometer', 'StormWatch', 'Trail', 'Sensors']) expect(isScreenShown(s, 'windows')).toBe(false);
    expect(isScreenShown('NoiseMeter', 'windows')).toBe(true);
    expect(isScreenShown('Recorder', 'windows')).toBe(true);
    expect(supportLevel('Trail', 'web')).toBe('partial');
  });
  it('keeps the compass on the web, where phones report orientation', () => {
    expect(isScreenShown('Compass', 'web')).toBe(true);
    expect(isScreenShown('VoiceLab', 'web')).toBe(false);
  });
  it('leaves screens that are not listed alone', () => {
    expect(supportLevel('Chat', 'web')).toBe('full');
    expect(shownOnly([{ to: 'Chat' }, { to: 'Pedometer' }, { to: undefined }], (x) => x.to, 'windows')).toEqual([{ to: 'Chat' }, { to: undefined }]);
  });
  it('the search palette lists every screen on Android', () => {
    expect(listDestinations().some((d) => d.route === 'Pedometer')).toBe(true);
  });
});
