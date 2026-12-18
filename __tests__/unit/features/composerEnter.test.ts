import { composerKeyHandler } from '../../../src/components/ChatInput/composerKeys';

it('on the desktop, Enter sends and stops the browser from adding a new line', () => {
  const send = jest.fn();
  const browserKey = { key: 'Enter', shiftKey: false, preventDefault: jest.fn() };
  const wrapper = { nativeEvent: browserKey, preventDefault: jest.fn() };
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: 'web' } }));
    const { composerKeyHandler: handler } = require('../../../src/components/ChatInput/composerKeys');
    handler(send)(wrapper);
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(browserKey.preventDefault).toHaveBeenCalled();
});

it('Shift+Enter still starts a new line', () => {
  const send = jest.fn();
  composerKeyHandler(send)({ nativeEvent: { key: 'Enter', shiftKey: true }, preventDefault: jest.fn() });
  expect(send).not.toHaveBeenCalled();
});
