import { packingList, parseSuggestions, planTrip, travelMinutes } from '../../src/trip/trip';
import { findCities } from '../../src/trip/geo';

const p = (id: string, name: string, lat?: number, lon?: number, minutes = 120) => ({ id, name, lat, lon, minutes });
// Two clusters about 7 km apart in Paris (centre and the northern hill), and one far-off place.
const centre = [p('a', 'Louvre', 48.8606, 2.3376), p('b', 'Notre-Dame', 48.853, 2.3499), p('c', 'Orsay', 48.86, 2.3266)];
const north = [p('d', 'Sacre-Coeur', 48.8867, 2.3431), p('e', 'Montmartre museum', 48.8885, 2.3405)];

describe('trip planning', () => {
  it('keeps nearby places on the same day, in a nearest-next order, with times that add up', () => {
    const it = planTrip({ days: 2, mode: 'walk', startHour: 9, endHour: 18, places: [north[0], centre[0], north[1], centre[1], centre[2]] });
    const names = it.days.map((d) => d.stops.map((s) => s.place.name));
    expect(it.leftOut).toEqual([]);
    expect(names.flat().sort()).toEqual(['Louvre', 'Montmartre museum', 'Notre-Dame', 'Orsay', 'Sacre-Coeur']);
    // The two northern places are never split from each other by a centre place.
    const flat = names.flat();
    expect(Math.abs(flat.indexOf('Sacre-Coeur') - flat.indexOf('Montmartre museum'))).toBe(1);
    const first = it.days[0].stops[0];
    expect(first.arrive).toBe('09:00'); expect(first.leave).toBe('11:00');
    expect(it.days[0].stops[1].travelMinutes).toBeGreaterThan(0);
    expect(it.warnings.join(' ')).toMatch(/straight-line/);
  });
  it('never goes past the hours of the day: what does not fit is listed', () => {
    const many = Array.from({ length: 10 }, (_v, i) => p(`x${i}`, `Place ${i}`, 48.85 + i * 0.001, 2.35, 120));
    const it = planTrip({ days: 2, mode: 'walk', startHour: 9, endHour: 18, places: many });
    expect(it.days.every((d) => d.usedMinutes <= 540)).toBe(true);
    expect(it.days.flatMap((d) => d.stops).length).toBe(10 - it.leftOut.length);
    expect(it.leftOut.length).toBeGreaterThan(0);
    expect(it.warnings[0]).toMatch(/did not fit in 2 days/);
  });
  it('puts places with no position after the located ones, in the order given, without invented travel', () => {
    const it = planTrip({ days: 1, mode: 'walk', startHour: 9, endHour: 18, places: [p('u', 'A friend\'s house'), centre[0], p('v', 'The market')] });
    expect(it.days[0].stops.map((s) => s.place.name)).toEqual(['Louvre', 'A friend\'s house', 'The market']);
    expect(it.days[0].stops.slice(1).every((s) => s.travelMinutes === 0 && !s.located)).toBe(true);
    expect(it.warnings.join(' ')).toMatch(/2 places have no position/);
  });
  it('travel takes less time by car than on foot', () => {
    const a = { lat: 48.8606, lon: 2.3376 }; const b = { lat: 48.8867, lon: 2.3431 };
    expect(travelMinutes(a, b, 'car')).toBeLessThan(travelMinutes(a, b, 'walk') / 4);
  });
  it('makes a packing list from the days, the month and the activities, with no repeats', () => {
    const winter = packingList({ days: 10, month: 1, activities: ['ski', 'city'] });
    expect(winter).toContain('Warm coat'); expect(winter).toContain('Goggles'); expect(winter).toContain('Laundry bag and detergent'); expect(winter).toContain('8 tops'.replace('8', '7'));
    expect(new Set(winter).size).toBe(winter.length);
    expect(packingList({ days: 3, month: 7, activities: ['beach'] })).toEqual(expect.arrayContaining(['Sun hat', 'Swimwear', '3 tops']));
  });
  it('reads the AI\'s place ideas: names and minutes only, no chatter, no repeats', () => {
    expect(parseSuggestions('Sure! Here are some places:\n1. Louvre Museum | 180\n- **Eiffel Tower** | 90 min\n* Louvre Museum | 60\n3) Seine walk\nNote: check opening hours')).toEqual([{ name: 'Louvre Museum', minutes: 180 }, { name: 'Eiffel Tower', minutes: 90 }, { name: 'Seine walk', minutes: 90 }]);
  });
  it('finds cities from the built-in list, largest first', () => {
    expect(findCities('paris')[0]).toMatchObject({ name: 'Paris', country: 'France' });
    expect(findCities('p')).toEqual([]);
  });
});

describe('review regressions', () => {
  it('a visit longer than a whole day is left out on its own and does not empty the plan', () => {
    const it = planTrip({ days: 3, mode: 'walk', startHour: 9, endHour: 12, places: [{ id: 'm', name: 'Museum', minutes: 240 }, { id: 'a', name: 'Cafe', minutes: 60 }, { id: 'b', name: 'Park', minutes: 60 }] });
    expect(it.leftOut.map((x) => x.name)).toEqual(['Museum']);
    expect(it.days.flatMap((d) => d.stops.map((s) => s.place.name))).toEqual(['Cafe', 'Park']);
  });
});
