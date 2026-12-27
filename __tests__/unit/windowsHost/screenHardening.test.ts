/**
 * S2-01 screen tool text: protected windows and password fields are named plainly, and after-action
 * readback lines never claim more than the host verified.
 */
import { describeAfter, describeLook, runScreenToolOutput, resetScreenObservation } from '../../../src/windowsHost/screenTools';
import { useDesktopSettings } from '../../../src/windowsHost/desktopSettings';

const baseLook = {
  window: 'Notepad', screen: { w: 1920, h: 1080 }, elements: [], windows: [], observationId: 'obs-1',
};

describe('screen tool hardening text', () => {
  it('tells the model to hand a protected window to the person and never to type in a password field', () => {
    const protectedLook = describeLook({ ...baseLook, protected: true, protectedReason: 'This window is protected by Windows (UAC). Ask the person to use it by hand.' } as never);
    expect(protectedLook).toContain('Ask the person to use it by hand');
    const password = describeLook({
      ...baseLook,
      focused: { name: 'Password', type: 'Edit', automationId: 'pwd', password: true },
      elements: [{ name: 'Password', type: 'Edit', x: 10, y: 10, w: 100, h: 30, password: true }],
    } as never);
    expect(password).toContain('never types a password');
    expect(password).toContain('password field: never type here');
  });

  it('describes after-action readback honestly, including when the state could not be read', () => {
    const line = describeAfter({
      available: true, window: 'Invoice', focused: { name: 'Save', type: 'Button' }, titleChanged: true, focusChanged: false,
    });
    expect(line).toContain('After: active window "Invoice"');
    expect(line).toContain('focus on Save');
    expect(line).toContain('window title changed');
    expect(describeAfter({ available: false, reason: 'UIA read failed' })).toContain('could not be read: UIA read failed');
    expect(describeAfter({ available: true, window: 'Invoice' }, true)).toContain('Verified: that window is now in front.');
    expect(describeAfter({ available: true, window: 'Invoice' }, false)).toContain('did not confirm that window is in front');
    expect(describeAfter(undefined)).toBe('');
  });

  it('adds the after-action line to tool results returned to the model', async () => {
    resetScreenObservation();
    useDesktopSettings.setState({ screenControl: true });
    (globalThis as any).atlasHost = {
      ext: async (name: string) => {
        if (name === 'screen:look') return { ...baseLook, observationId: 'obs-9' };
        if (name === 'screen:click') return { clicked: 'Button "Save"', x: 10, y: 20, button: 'left', times: 1, after: { available: true, window: 'Notepad', focused: { name: 'Save', type: 'Button' }, titleChanged: true } };
        if (name === 'screen:focus') return { focused: 'Invoice', app: 'ledger', foregroundVerified: true, after: { available: true, window: 'Invoice', hwnd: 7 } };
        return { ok: true };
      },
    };
    try {
      await runScreenToolOutput('screen_look', {});
      const clicked = await runScreenToolOutput('screen_click', { element: 1 });
      expect(clicked.content).toContain('After: active window "Notepad"');
      expect(clicked.content).toContain('The last look is used up');
      await runScreenToolOutput('screen_look', {});
      const focused = await runScreenToolOutput('screen_focus', { window: 1 });
      expect(focused.content).toContain('Verified: that window is now in front.');
    } finally {
      delete (globalThis as any).atlasHost;
    }
  });
});
