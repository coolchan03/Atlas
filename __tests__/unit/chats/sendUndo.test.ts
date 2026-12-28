import { createSendUndoController, normalizeSendUndoWindow, SEND_UNDO_WINDOW_MS } from '../../../src/chats/sendUndo';

describe('send undo window', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('clamps the window to 0–5000 ms', () => {
    expect(normalizeSendUndoWindow(0)).toBe(0);
    expect(normalizeSendUndoWindow(-5)).toBe(0);
    expect(normalizeSendUndoWindow(Number.NaN)).toBe(0);
    expect(normalizeSendUndoWindow(SEND_UNDO_WINDOW_MS)).toBe(4000);
    expect(normalizeSendUndoWindow(9000)).toBe(5000);
  });

  it('dispatches after the delay and can be taken back before it fires', () => {
    const dispatch = jest.fn();
    const controller = createSendUndoController<string>(dispatch);
    controller.schedule('first', 4000);
    expect(controller.hasPending()).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
    expect(controller.undo()).toBe('first');
    jest.advanceTimersByTime(5000);
    expect(dispatch).not.toHaveBeenCalled();
    expect(controller.hasPending()).toBe(false);

    controller.schedule('second', 4000);
    jest.advanceTimersByTime(3999);
    expect(dispatch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(dispatch).toHaveBeenCalledWith('second');
  });

  it('flushes a waiting send before a second send or on unmount', () => {
    const dispatch = jest.fn();
    const controller = createSendUndoController<string>(dispatch);
    controller.schedule('old', 4000);
    controller.schedule('new', 4000);
    expect(dispatch).toHaveBeenNthCalledWith(1, 'old');
    controller.flush();
    expect(dispatch).toHaveBeenNthCalledWith(2, 'new');
    expect(dispatch).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(5000);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('sends at once when the configured window is zero', () => {
    const dispatch = jest.fn();
    const controller = createSendUndoController<string>(dispatch);
    controller.schedule('now', 0);
    expect(dispatch).toHaveBeenCalledWith('now');
    expect(controller.hasPending()).toBe(false);
    expect(controller.undo()).toBeNull();
  });
});
