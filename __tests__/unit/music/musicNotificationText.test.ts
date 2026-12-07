import { musicNotification } from '../../../src/music/musicControls';

it('says the title, whether it loops, and whether it has a length (live when it has none)', () => {
  expect(musicNotification({ current: null, playing: false, paused: false })).toBeNull();
  expect(musicNotification({ current: { title: 'Rain', seconds: 120 }, playing: true, paused: false, looping: false }))
    .toEqual({ title: 'Rain', text: 'Atlas Music Studio', playing: true });
  expect(musicNotification({ current: { title: 'White noise', seconds: 120 }, playing: false, paused: true, looping: true }))
    .toEqual({ title: 'White noise', text: 'Atlas Music Studio · Looping', playing: false });
  expect(musicNotification({ current: { title: 'Ocean' }, playing: true, paused: false, looping: true }))
    .toEqual({ title: 'Ocean', text: 'Atlas Music Studio · Looping · Live', playing: true });
});
