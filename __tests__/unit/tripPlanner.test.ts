import { planTrip, seasonFor, languageForCountry, buildTripQuiz } from '../../src/language/tripPlanner';
import { useTripStore } from '../../src/language/tripStore';

const frankfurt = { city: 'Frankfurt', country: 'Germany', mode: 'train' as const, startDate: '2026-12-17', concerns: 'Is it icy?' };

describe('seasonFor', () => {
  it('maps months to seasons, December is winter', () => {
    expect(seasonFor('2026-12-10')).toBe('winter');
    expect(seasonFor('2026-01-05')).toBe('winter');
    expect(seasonFor('2026-04-01')).toBe('spring');
    expect(seasonFor('2026-07-20')).toBe('summer');
    expect(seasonFor('2026-10-02')).toBe('autumn');
  });
  it('rejects a malformed date', () => {
    expect(seasonFor('17/12/2026')).toBeNull();
  });
});

describe('planTrip', () => {
  it('picks German, train words and winter words for a December train trip', () => {
    const r = planTrip(frankfurt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.language).toBe('de-DE');
    expect(r.plan.season).toBe('winter');
    const texts = r.plan.sections.flatMap((s) => s.items.map((i) => i.text));
    expect(texts).toEqual(expect.arrayContaining(['Wann fährt der Zug ab?', 'Wo ist der Bahnhof?', 'Es ist sehr kalt.', 'Frohe Weihnachten!']));
    expect(texts).not.toContain('Es ist sehr heiß.');
  });

  it('uses plane words and summer words for a July plane trip to Spain', () => {
    const r = planTrip({ ...frankfurt, country: 'Spain', mode: 'plane', startDate: '2026-07-01' });
    if (!r.ok) throw new Error(r.error);
    const texts = r.plan.sections.flatMap((s) => s.items.map((i) => i.text));
    expect(r.plan.language).toBe('es-ES');
    expect(texts).toContain('¿Dónde está el aeropuerto?');
    expect(texts).toContain('Hace mucho calor.');
    expect(texts).not.toContain('Hace mucho frío.');
  });

  it('says so for a country with no phrase bank', () => {
    expect(languageForCountry('Atlantis')).toBeNull();
    const r = planTrip({ ...frankfurt, country: 'Atlantis' });
    expect(r.ok).toBe(false);
  });
});

describe('buildTripQuiz', () => {
  it('asks each planned phrase once with the right answer among four options', () => {
    const r = planTrip(frankfurt);
    if (!r.ok) throw new Error(r.error);
    const items = r.plan.sections.flatMap((s) => s.items);
    const quiz = buildTripQuiz(items, 3);
    expect(quiz).toHaveLength(items.length);
    for (const q of quiz) {
      expect(q.options).toHaveLength(4);
      expect(q.options).toContain(q.answer);
    }
  });
});

describe('useTripStore', () => {
  beforeEach(() => useTripStore.setState({ trips: [] }));
  it('saves a trip, adds notes, and removes it', () => {
    const id = useTripStore.getState().addTrip(frankfurt);
    useTripStore.getState().addNote(id, '  Ask about the Christmas market hours  ');
    useTripStore.getState().addNote(id, '   ');
    const trip = useTripStore.getState().trips[0];
    expect(trip.id).toBe(id);
    expect(trip.notes).toEqual(['Ask about the Christmas market hours']);
    useTripStore.getState().removeTrip(id);
    expect(useTripStore.getState().trips).toHaveLength(0);
  });
});
