import { moveToAtlantisLook, previousLookSettings } from '../../../src/theme/atlantisUpgrade';

describe('the one-time move to the Atlantis look', () => {
  const picked = { appearance: { skin: 'terminal', palette: 'terminal', textSize: 'large', motion: 'reduced' }, navBar: { order: ['chats', 'models'] } } as any;

  it('moves someone who picked a look to Atlantis, keeps text size and motion, and saves the old look', () => {
    const out = moveToAtlantisLook(picked, { ...picked }, 1000);
    expect(out.atlantisLookApplied).toBe(true);
    expect(out.appearance).toEqual({ textSize: 'large', motion: 'reduced' });
    expect(out.navBar).toBeUndefined();
    expect(out.lookBeforeAtlantis).toEqual({ appearance: picked.appearance, navBar: picked.navBar, movedAt: 1000 });
  });

  it('moves an imported theme too, and keeps it to put back', () => {
    const custom = { appearance: { custom: { name: 'Mine', light: { background: '#101010' } } } } as any;
    const out = moveToAtlantisLook(custom, { ...custom });
    expect(out.appearance).toBeUndefined();
    expect(out.lookBeforeAtlantis?.appearance?.custom?.name).toBe('Mine');
  });

  it('runs once: settings saved after the move are left alone', () => {
    const moved = moveToAtlantisLook(picked, { ...picked });
    const chosenAgain = { ...moved, appearance: { skin: 'retro' } } as any;
    expect(moveToAtlantisLook(chosenAgain, { ...chosenAgain })).toEqual(chosenAgain);
  });

  it('a fresh install has nothing saved, so nothing moves and nothing is kept', () => {
    const merged = { atlantisLookApplied: true } as any;
    expect(moveToAtlantisLook(undefined, merged)).toBe(merged);
  });

  it('someone who never picked a look gets no earlier look to put back', () => {
    const out = moveToAtlantisLook({} as any, {} as any);
    expect(out.atlantisLookApplied).toBe(true);
    expect(out.lookBeforeAtlantis).toBeUndefined();
    expect(previousLookSettings(out)).toBeNull();
  });

  it('putting the earlier look back keeps the text size chosen since', () => {
    const moved = { ...moveToAtlantisLook(picked, { ...picked }), appearance: { textSize: 'huge' } } as any;
    expect(previousLookSettings(moved)).toEqual({ appearance: { ...picked.appearance, textSize: 'huge', motion: 'reduced' }, navBar: picked.navBar });
  });
});
