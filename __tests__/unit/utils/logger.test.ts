describe('logger debug sink', () => {
  afterEach(() => {
    jest.resetModules();
    delete process.env.DEBUG_LOGS;
  });

  it('does not recursively log when stderr is unavailable', () => {
    process.env.DEBUG_LOGS = '1';
    let logger: { warn: (...args: unknown[]) => void } = { warn: () => undefined };
    jest.isolateModules(() => { logger = require('../../../src/utils/logger').default; });
    const write = jest.spyOn(process.stderr, 'write').mockImplementation(() => { throw new Error('closed'); });

    try { expect(() => logger.warn('debug trace')).not.toThrow(); }
    finally { write.mockRestore(); }
  });
});
