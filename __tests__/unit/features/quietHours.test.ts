import { isQuietAt, minutesUntilQuietEnds, isValidQuietWindow, DEFAULT_QUIET_HOURS } from '../../../src/services/quietHours';

const night = { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 };
const day = { enabled: true, startMinute: 9 * 60, endMinute: 17 * 60 };

describe('quiet hours', () => {
  it('is never quiet when disabled', () => {
    expect(isQuietAt({ ...night, enabled: false }, 23 * 60)).toBe(false);
  });
  it('handles a window that crosses midnight', () => {
    expect(isQuietAt(night, 23 * 60)).toBe(true);
    expect(isQuietAt(night, 3 * 60)).toBe(true);
    expect(isQuietAt(night, 7 * 60)).toBe(false);
    expect(isQuietAt(night, 12 * 60)).toBe(false);
  });
  it('handles a same-day window', () => {
    expect(isQuietAt(day, 10 * 60)).toBe(true);
    expect(isQuietAt(day, 17 * 60)).toBe(false);
  });
  it('counts minutes until the window ends', () => {
    expect(minutesUntilQuietEnds(night, 23 * 60)).toBe(8 * 60);
    expect(minutesUntilQuietEnds(night, 12 * 60)).toBe(0);
  });
  it('validates minutes of day and defaults to off', () => {
    expect(isValidQuietWindow(night)).toBe(true);
    expect(isValidQuietWindow({ ...night, endMinute: 1440 })).toBe(false);
    expect(DEFAULT_QUIET_HOURS.enabled).toBe(false);
  });
});
