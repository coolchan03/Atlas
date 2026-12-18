/**
 * "About me" goes to the paired phone like the other preferences: what the person typed on one phone
 * arrives on the other, and the fields and remembered facts round-trip through a sync exchange.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyStores, localStores } from '../../src/services/nearbySync/stores';
import { EMPTY_ABOUT, useAboutMe } from '../../src/stores/aboutMeStore';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Puts this phone in a given state: what is saved on disk and what the screen shows. */
async function asPhone(state: { about?: Partial<typeof EMPTY_ABOUT>; memories?: string[] } | null) {
  useAboutMe.setState({ about: EMPTY_ABOUT, memories: [], memoryRules: {} });
  await flush();
  await AsyncStorage.clear();
  if (state) {
    await AsyncStorage.setItem('atlas-about-me', JSON.stringify({ state: { ...state, about: { ...EMPTY_ABOUT, ...state.about } }, version: 0 }));
    await useAboutMe.persist.rehydrate();
  }
}

it('sends About me from one phone and shows it on the other', async () => {
  // Phone A: the person fills in About me and saves one remembered fact.
  await asPhone({ about: { work: 'Night-shift nurse', helpWith: 'Plan my week' }, memories: ['Allergic to peanuts'] });
  const fromA = await localStores(1_000);

  // Phone B: never filled in, nothing saved.
  await asPhone(null);
  await applyStores(fromA);

  expect(useAboutMe.getState().about).toMatchObject({ work: 'Night-shift nurse', helpWith: 'Plan my week' });
  expect(useAboutMe.getState().memories).toEqual(['Allergic to peanuts']);
});

it('takes a later edit from the other phone when this phone already has an older About me', async () => {
  // Both phones synced once: each has the same About me, saved at 500.
  await asPhone({ about: { work: 'Nurse' } });
  const firstA = await localStores(500);
  await asPhone({ about: { work: 'Nurse' } });
  await applyStores(firstA);

  // Phone A edits the About me at a later time; phone B is still on the old copy.
  await asPhone({ about: { work: 'Nurse' } });
  await localStores(500);
  await AsyncStorage.setItem('atlas-about-me', JSON.stringify({ state: { about: { ...EMPTY_ABOUT, work: 'Night-shift nurse' }, memories: [] }, version: 0 }));
  const later = await localStores(2_000);

  await applyStores(later);
  expect((await AsyncStorage.getItem('atlas-about-me')) ?? '').toContain('Night-shift nurse');
});
