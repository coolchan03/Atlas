import {
  FOLLOW_THRESHOLD, followOnContentSize, followOnLayout, followOnScroll, initialFollowState, isNearBottom,
  jumpToLatest, jumpToLatestLabel, pauseFollow,
} from '../../../src/roundtable/followScroll';

describe('roundtable smart follow', () => {
  it('treats the reader as near the bottom only within the threshold', () => {
    expect(FOLLOW_THRESHOLD).toBe(80);
    expect(isNearBottom(720, 1200, 400)).toBe(true); // 80 px from the end
    expect(isNearBottom(719, 1200, 400)).toBe(false); // 81 px
    expect(isNearBottom(0, 300, 500)).toBe(true); // short content fits
  });

  it('starts following and keeps following when the reader reaches the end', () => {
    const state = initialFollowState();
    expect(state.following).toBe(true);
    const moved = followOnScroll(state, { offsetY: 790, contentHeight: 1200, viewportHeight: 400, turnCount: 3 });
    expect(moved).toMatchObject({ following: true, pendingTurns: 0, seenTurns: 3, offsetY: 790 });
  });

  it('pauses when the reader scrolls up and keeps their current turns as seen', () => {
    const state = { ...initialFollowState(), seenTurns: 2 };
    const paused = followOnScroll(state, { offsetY: 120, contentHeight: 1200, viewportHeight: 400, turnCount: 4 });
    expect(paused).toMatchObject({ following: false, pendingTurns: 0, seenTurns: 4, offsetY: 120 });
  });

  it('does not scroll on new content while paused, keeps position, and counts new turns', () => {
    const paused = { ...initialFollowState(), following: false, seenTurns: 2, offsetY: 120, contentHeight: 1200, viewportHeight: 400 };
    const one = followOnContentSize(paused, { contentHeight: 1400, viewportHeight: 400, turnCount: 3 });
    expect(one.scrollToEnd).toBe(false);
    expect(one.state).toMatchObject({ following: false, pendingTurns: 1, offsetY: 120 });
    const two = followOnContentSize(one.state, { contentHeight: 1600, viewportHeight: 400, turnCount: 4 });
    expect(two.scrollToEnd).toBe(false);
    expect(two.state.pendingTurns).toBe(2);
    expect(two.state.offsetY).toBe(120);
  });

  it('does not add unseen turns when an image grows the content at the same turn count', () => {
    const paused = { ...initialFollowState(), following: false, seenTurns: 2, pendingTurns: 1, offsetY: 200, contentHeight: 1200, viewportHeight: 400 };
    const image = followOnContentSize(paused, { contentHeight: 1700, viewportHeight: 400, turnCount: 3 });
    expect(image.scrollToEnd).toBe(false);
    expect(image.state.pendingTurns).toBe(1);
    expect(image.state.offsetY).toBe(200);
  });

  it('scrolls to the end and clears pending turns while following', () => {
    const following = { ...initialFollowState(), pendingTurns: 2, seenTurns: 1 };
    const result = followOnContentSize(following, { contentHeight: 1500, viewportHeight: 400, turnCount: 4 });
    expect(result.scrollToEnd).toBe(true);
    expect(result.state).toMatchObject({ following: true, pendingTurns: 0, seenTurns: 4 });
  });

  it('keeps the reader place on viewport changes when paused, but follows when active', () => {
    const paused = { ...initialFollowState(), following: false, pendingTurns: 2, offsetY: 150 };
    const rotate = followOnLayout(paused, 700);
    expect(rotate.scrollToEnd).toBe(false);
    expect(rotate.state).toMatchObject({ viewportHeight: 700, offsetY: 150, pendingTurns: 2, following: false });
    const active = followOnLayout(initialFollowState(), 300);
    expect(active.scrollToEnd).toBe(true);
  });

  it('jump to latest resumes following and resets the new-turn count', () => {
    const paused = { ...initialFollowState(), following: false, pendingTurns: 3, seenTurns: 1 };
    expect(jumpToLatest(paused, 4)).toMatchObject({ following: true, pendingTurns: 0, seenTurns: 4 });
    expect(pauseFollow(jumpToLatest(paused, 4), 4)).toMatchObject({ following: false, pendingTurns: 0, seenTurns: 4 });
    expect(jumpToLatestLabel(0)).toBe('Jump to latest');
    expect(jumpToLatestLabel(1)).toBe('Jump to latest (1 new)');
    expect(jumpToLatestLabel(3)).toBe('Jump to latest (3 new)');
  });

  it('leaves pending turns alone when a paused reader scrolls further up, and clears them at the bottom', () => {
    const paused = { ...initialFollowState(), following: false, seenTurns: 2, pendingTurns: 2, offsetY: 300 };
    const up = followOnScroll(paused, { offsetY: 100, contentHeight: 1800, viewportHeight: 400, turnCount: 4 });
    expect(up).toMatchObject({ following: false, pendingTurns: 2, offsetY: 100 });
    const bottom = followOnScroll(up, { offsetY: 1320, contentHeight: 1800, viewportHeight: 400, turnCount: 4 });
    expect(bottom).toMatchObject({ following: true, pendingTurns: 0, seenTurns: 4 });
  });
});
