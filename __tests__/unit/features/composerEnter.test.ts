import { composerKeyHandler, sendsOnKey } from '../../../src/components/ChatInput/composerKeys';

it('on the desktop, Enter sends and stops the browser from adding a new line', () => {
  const send = jest.fn();
  const browserKey = { key: 'Enter', shiftKey: false, preventDefault: jest.fn() };
  const wrapper = { nativeEvent: browserKey, preventDefault: jest.fn() };
  expect(sendsOnKey({ key: 'Enter' }, 'windows')).toBe(true);
  expect(sendsOnKey({ key: 'Enter' }, 'web')).toBe(true);
  const previousHost = (globalThis as { atlasHost?: unknown }).atlasHost;
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  try {
    composerKeyHandler(send)(wrapper);
  } finally {
    if (previousHost === undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
    else (globalThis as { atlasHost?: unknown }).atlasHost = previousHost;
  }
  expect(send).toHaveBeenCalledTimes(1);
  expect(browserKey.preventDefault).toHaveBeenCalled();
});

it('sends Enter in a browser even when the web platform shim reports android', () => {
  const send = jest.fn();
  const previousDocument = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {};
  try {
    composerKeyHandler(send)({ nativeEvent: { key: 'Enter' }, preventDefault: jest.fn() });
  } finally {
    if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = previousDocument;
  }
  expect(send).toHaveBeenCalledTimes(1);
});

it('Shift+Enter still starts a new line on Windows and in a browser', () => {
  const send = jest.fn();
  const previousHost = (globalThis as { atlasHost?: unknown }).atlasHost;
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  try {
    composerKeyHandler(send)({ nativeEvent: { key: 'Enter', shiftKey: true }, preventDefault: jest.fn() });
  } finally {
    if (previousHost === undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
    else (globalThis as { atlasHost?: unknown }).atlasHost = previousHost;
  }
  expect(send).not.toHaveBeenCalled();
});

it('keeps Enter as a new line on a phone', () => {
  expect(sendsOnKey({ key: 'Enter' }, 'android')).toBe(false);
});
