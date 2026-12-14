import { boxOf, dragRect, fitted, holdForChat, takeForChat } from '../../../src/lookup/lookupBox';

describe('look up part of a picture', () => {
  it('places a tall picture in the middle of a wide frame', () => {
    expect(fitted({ width: 100, height: 200 }, { width: 400, height: 400 })).toEqual({ x: 100, y: 0, width: 200, height: 400 });
  });

  it('turns a drag into a box in fractions of the picture, kept inside it', () => {
    const area = fitted({ width: 100, height: 200 }, { width: 400, height: 400 });
    const rect = dragRect({ x: 350, y: 300 }, { x: 50, y: 100 }, area);
    expect(rect).toEqual({ x: 100, y: 100, width: 200, height: 200 });
    expect(boxOf(rect, area)).toEqual({ left: 0, top: 0.25, width: 1, height: 0.5 });
  });

  it('treats a tiny drag as a tap', () => {
    const area = { x: 0, y: 0, width: 300, height: 300 };
    expect(boxOf(dragRect({ x: 10, y: 10 }, { x: 20, y: 20 }, area), area)).toBeNull();
  });

  it('hands the cut picture to that chat once, and not to another chat', () => {
    const image = { uri: 'file:///cache/lookup.jpg', width: 300, height: 200 };
    holdForChat('chat-1', image, 1000);
    expect(takeForChat('chat-2', 1001)).toBeNull();
    expect(takeForChat('chat-1', 1002)).toEqual(image);
    expect(takeForChat('chat-1', 1003)).toBeNull();
  });

  it('drops a picture nobody took after two minutes', () => {
    holdForChat('chat-1', { uri: 'x', width: 1, height: 1 }, 0);
    expect(takeForChat(undefined, 1)).toBeNull();
    expect(takeForChat('chat-1', 3 * 60 * 1000)).toBeNull();
  });
});
