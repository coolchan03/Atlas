import { mirrorDevelopmentLog } from '../../../src/utils/developmentLogTap';
import { setSessionOnlyDiagnostics } from '../../../src/utils/diagnosticPrivacy';

describe('development diagnostic mirroring privacy', () => {
  afterEach(() => setSessionOnlyDiagnostics(false));

  it('does not send private-session lines to the logger, debug viewer, or persistent debug file', () => {
    const base = jest.fn();
    const add = jest.fn();
    const persist = jest.fn();
    setSessionOnlyDiagnostics(true);
    mirrorDevelopmentLog('error', ['PRIVATE-DEV-LOG-SENTINEL'], { base, add, persist });
    expect(base).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
  });

  it('continues mirroring ordinary development diagnostics', () => {
    const base = jest.fn();
    const add = jest.fn();
    const persist = jest.fn();
    mirrorDevelopmentLog('warn', ['disk low', { freeMb: 12 }], { base, add, persist });
    expect(base).toHaveBeenCalledWith('warn', ['disk low', { freeMb: 12 }]);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ level: 'warn', message: 'disk low {"freeMb":12}' }));
    expect(persist).toHaveBeenCalledWith('warn', 'disk low {"freeMb":12}');
  });
});
