const { clampBoundsToDisplays, MIN_WIDTH, MIN_HEIGHT } = require('../../../desktop/lib/windowBounds.cjs');

const display = (x: number, y: number, width: number, height: number) => ({ workArea: { x, y, width, height } });

describe('Windows saved window bounds', () => {
  it('keeps a window that is already inside a display', () => {
    expect(clampBoundsToDisplays({ x: 100, y: 80, width: 1000, height: 700 }, [display(0, 0, 1920, 1080)]))
      .toEqual({ x: 100, y: 80, width: 1000, height: 700 });
  });

  it('moves a window from a removed monitor onto the remaining display', () => {
    const result = clampBoundsToDisplays({ x: 2400, y: 100, width: 900, height: 600 }, [display(0, 0, 1920, 1080)]);
    expect(result).toEqual({ x: 1020, y: 100, width: 900, height: 600 });
  });

  it('keeps the window on the secondary display it overlaps most', () => {
    const displays = [display(0, 0, 1920, 1080), display(1920, 0, 1280, 1024)];
    expect(clampBoundsToDisplays({ x: 2100, y: 50, width: 800, height: 600 }, displays))
      .toEqual({ x: 2100, y: 50, width: 900, height: 600 });
    const shifted = clampBoundsToDisplays({ x: 3000, y: 900, width: 800, height: 600 }, displays);
    expect(shifted.x + shifted.width).toBeLessThanOrEqual(1920 + 1280);
    expect(shifted.y + shifted.height).toBeLessThanOrEqual(1024);
  });

  it('shrinks a window larger than the display and enforces a minimum usable size', () => {
    const huge = clampBoundsToDisplays({ x: 0, y: 0, width: 4000, height: 3000 }, [display(0, 0, 1366, 768)]);
    expect(huge).toEqual({ x: 0, y: 0, width: 1366, height: 768 });
    const tiny = clampBoundsToDisplays({ x: 10, y: 10, width: 100, height: 80 }, [display(0, 0, 1920, 1080)]);
    expect(tiny).toEqual({ x: 10, y: 10, width: MIN_WIDTH, height: MIN_HEIGHT });
  });

  it('handles saved bounds that are not numbers and an empty display list', () => {
    const fallback = clampBoundsToDisplays({ x: undefined, y: NaN, width: 'wide', height: null }, []);
    expect(fallback).toEqual({ x: 0, y: 0, width: 1280, height: 860 });
    const negative = clampBoundsToDisplays({ x: -500, y: -300, width: 500, height: 400 }, [display(0, 0, 1920, 1080)]);
    expect(negative.x).toBeGreaterThanOrEqual(0);
    expect(negative.y).toBeGreaterThanOrEqual(0);
  });
});
