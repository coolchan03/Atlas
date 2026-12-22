/** Regression tests for bugs found in the desktop, web, phone, navigation and shell layers. */
import path from 'node:path';

jest.mock('electron', () => ({ protocol: {} }), { virtual: true });

import { useDesktopLayout } from '../../src/windowsHost/desktopLayout';
import { MAX_TABS, type WorkspaceTab } from '../../src/windowsHost/workspaceTabs';
import { shouldSkipShortcut, isTextEntryTarget } from '../../src/navigation/useKeyboardShortcuts';
import { wrapHtml } from '../../web/src/shims/webview';

const chat = (id: string): WorkspaceTab => ({ kind: 'chat', id });

describe('desktop, web, phone, navigation and shell fixes', () => {
  it('setTabs clears the active tab when its tab is dropped by the tab limit', () => {
    const many = Array.from({ length: MAX_TABS + 1 }, (_, i) => chat(`c${i}`));
    useDesktopLayout.setState({ tabs: many, activeTabKey: 'chat:c0' });
    useDesktopLayout.getState().setTabs(many);
    expect(useDesktopLayout.getState().tabs).toHaveLength(MAX_TABS);
    expect(useDesktopLayout.getState().tabs.some((t) => t.id === 'c0')).toBe(false);
    expect(useDesktopLayout.getState().activeTabKey).toBeNull();

    useDesktopLayout.getState().setTabs(many);
    useDesktopLayout.setState({ activeTabKey: `chat:c${MAX_TABS}` });
    useDesktopLayout.getState().setTabs(many);
    expect(useDesktopLayout.getState().activeTabKey).toBe(`chat:c${MAX_TABS}`);
    useDesktopLayout.setState({ tabs: [], activeTabKey: null });
  });

  it('leaves Alt+Left to text boxes so it moves by word instead of going back', () => {
    for (const tag of ['TEXTAREA', 'INPUT']) expect(isTextEntryTarget({ tagName: tag, type: 'text' })).toBe(true);
    expect(isTextEntryTarget({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(isTextEntryTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTextEntryTarget({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isTextEntryTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isTextEntryTarget(null)).toBe(false);
    expect(shouldSkipShortcut('goBack', { tagName: 'TEXTAREA' })).toBe(true);
    expect(shouldSkipShortcut('goBack', { tagName: 'BODY' })).toBe(false);
    expect(shouldSkipShortcut('newChat', { tagName: 'TEXTAREA' })).toBe(false);
  });

  it('keeps a doctype first when adding the page bridge to html without a head', () => {
    const out = wrapHtml('<!DOCTYPE html><html><body><p>hi</p></body></html>');
    expect(out.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(out.indexOf('ReactNativeWebView')).toBeGreaterThan(0);
    expect(out.indexOf('ReactNativeWebView')).toBeLessThan(out.indexOf('<html>'));
  });

  it('treats a sibling folder with the same prefix as outside the web folder', () => {
    const proto = require('../../desktop/lib/protocol.cjs');
    expect(proto.isInside('/app/web', '/app/web/index.html')).toBe(true);
    expect(proto.isInside('/app/web', '/app/web')).toBe(true);
    expect(proto.isInside('/app/web', '/app/web-evil/index.html')).toBe(false);
    expect(proto.isInside('/app/web', '/app/secret.txt')).toBe(false);
  });

  it('answers bad byte ranges with 416 data instead of a broken partial response', () => {
    const { byteRange } = require('../../desktop/lib/protocol.cjs');
    expect(byteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(byteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(byteRange('bytes=95-', 100)).toEqual({ start: 95, end: 99 });
    expect(byteRange('bytes=-', 100)).toBe('invalid');
    expect(byteRange('bytes=-0', 100)).toBe('invalid');
    expect(byteRange('bytes=20-10', 100)).toBe('invalid');
    expect(byteRange('bytes=100-', 100)).toBe('invalid');
    expect(byteRange('bytes=0-1,5-6', 100)).toBeNull();
    expect(byteRange('', 100)).toBeNull();
  });

  it('finds the drive data folder from PORTABLE_EXECUTABLE_FILE when only that variable is set', () => {
    const portable = require('../../desktop/lib/portable.cjs');
    const file = 'E:\\Apps\\Atlantis.exe';
    expect(portable.portableDir({ env: { PORTABLE_EXECUTABLE_FILE: file }, execPath: 'C:\\Temp\\x\\Atlantis.exe', exists: () => false }))
      .toBe(path.join(path.dirname(file), 'AtlasData'));
  });
});
