import { checkWhatsNew, dismissWhatsNew, releaseForLabel, WHATS_NEW_SEEN_KEY, type WhatsNewStorage } from '../../src/services/whatsNew';

function memoryStorage(initial: Record<string, string> = {}): WhatsNewStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: async (key) => (key in data ? data[key] : null),
    setItem: async (key, value) => { data[key] = value; },
  };
}

it('finds notes from a version label with or without a build suffix', () => {
  expect(releaseForLabel('0.615')?.version).toBe('0.615');
  expect(releaseForLabel('0.615.0 (build 702)')?.version).toBe('0.615');
  expect(releaseForLabel('0.614')?.version).toBe('0.614');
  expect(releaseForLabel('0.613')?.version).toBe('0.613');
  expect(releaseForLabel('0.612')).toBeNull();
  expect(releaseForLabel('')).toBeNull();
});

it('shows the 0.615 audit notes once after updating from 0.614', async () => {
  const storage = memoryStorage({ [WHATS_NEW_SEEN_KEY]: '0.614' });
  const result = await checkWhatsNew('0.615 (build 702)', storage);
  expect(result.show).toBe(true);
  expect(result.release?.version).toBe('0.615');
  expect(result.release?.highlights.length).toBeGreaterThan(3);
});

it('records the first install without showing notes', async () => {
  const storage = memoryStorage();
  await expect(checkWhatsNew('0.613 (build 700)', storage)).resolves.toEqual({ show: false, release: null, currentLabel: '0.613 (build 700)' });
  expect(storage.data[WHATS_NEW_SEEN_KEY]).toBe('0.613 (build 700)');
});

it('shows notes once after an update and keeps them closed after dismiss', async () => {
  const storage = memoryStorage({ [WHATS_NEW_SEEN_KEY]: '0.613 (build 699)' });
  const result = await checkWhatsNew('0.613 (build 700)', storage);
  expect(result.show).toBe(true);
  expect(result.release?.version).toBe('0.613');
  expect(result.release?.highlights.length).toBeGreaterThan(3);

  await dismissWhatsNew('0.613 (build 700)', storage);
  expect(storage.data[WHATS_NEW_SEEN_KEY]).toBe('0.613 (build 700)');
  await expect(checkWhatsNew('0.613 (build 700)', storage)).resolves.toEqual({ show: false, release: null, currentLabel: '0.613 (build 700)' });
});

it('records a new version with no notes without showing an empty card', async () => {
  const storage = memoryStorage({ [WHATS_NEW_SEEN_KEY]: '0.612' });
  await expect(checkWhatsNew('0.616 (build 703)', storage)).resolves.toEqual({ show: false, release: null, currentLabel: '0.616 (build 703)' });
  expect(storage.data[WHATS_NEW_SEEN_KEY]).toBe('0.616 (build 703)');
});
