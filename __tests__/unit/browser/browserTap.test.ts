import vm from 'vm';
import { tapScript } from '../../../src/services/browser/browserTap';

function runTap(script: string, element: Record<string, unknown> | null, width = 400, height = 800, MouseEventMock?: unknown) {
  const doc = { elementFromPoint: jest.fn(() => element) };
  const win = { innerWidth: width, innerHeight: height };
  vm.runInNewContext(script, { window: win, document: doc, MouseEvent: MouseEventMock });
  return { doc, win };
}

describe('screenshot coordinate tap (L01)', () => {
  it('uses el.click once and does not also dispatch synthetic mouse or click events', () => {
    const click = jest.fn();
    const dispatchEvent = jest.fn();
    const element = {
      click,
      dispatchEvent,
      scrollIntoView: jest.fn(),
      getBoundingClientRect: jest.fn(() => ({ left: 10, top: 20, width: 100, height: 40 })),
    };
    const script = tapScript(120, 300, { width: 400, height: 600 });
    runTap(script, element, 400, 800);

    expect(click).toHaveBeenCalledTimes(1);
    expect(dispatchEvent).not.toHaveBeenCalled();
    expect(script).not.toMatch(/mousedown|mouseup/i);
    expect((script.match(/el\.click\(\)/g) ?? []).length).toBe(1);
  });

  it('falls back to one click event only when the element has no click function', () => {
    const dispatchEvent = jest.fn();
    const element = {
      dispatchEvent,
      scrollIntoView: jest.fn(),
      getBoundingClientRect: jest.fn(() => ({ left: 5, top: 6, width: 20, height: 20 })),
    };
    class FakeMouseEvent {
      type: string;
      options: Record<string, unknown>;
      constructor(type: string, options: Record<string, unknown>) { this.type = type; this.options = options; }
    }
    runTap(tapScript(50, 70), element, 400, 800, FakeMouseEvent);

    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    const event = dispatchEvent.mock.calls[0][0] as FakeMouseEvent;
    expect(event.type).toBe('click');
    expect(event.options).toMatchObject({ bubbles: true, cancelable: true, clientX: 15, clientY: 16, button: 0 });
  });

  it('scales screenshot pixels to the CSS viewport and fails closed when no element is at the point', () => {
    const element = {
      click: jest.fn(),
      dispatchEvent: jest.fn(),
      scrollIntoView: jest.fn(),
      getBoundingClientRect: jest.fn(() => ({ left: 0, top: 0, width: 10, height: 10 })),
    };
    const { doc } = runTap(tapScript(200, 300, { width: 400, height: 600 }), element, 200, 400);
    expect(doc.elementFromPoint).toHaveBeenCalledWith(100, 200);

    runTap(tapScript(1, 2), null, 10, 10);
    expect(element.click).toHaveBeenCalledTimes(1);
  });
});
