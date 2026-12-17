import { mergeWorkspaces, usePractice, MAX_CLIENTS } from '../../../src/practice/practiceStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { newClient } from '../../../src/practice/clients';

const empty = { clients: [], business: '', letterTemplate: 'device letter', setupDone: [], idealClient: '' };

beforeEach(() => {
  usePractice.setState({ clients: [], business: '', idealClient: '', setupDone: [] });
  useProjectStore.setState({ projects: [{ id: 'biz', name: 'Northstar', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' }] as never });
});

it('adds device clients once, keeps project settings, and fills empty ones from the device', () => {
  const shared = newClient('Shared');
  const { workspace, moved } = mergeWorkspaces(
    { ...empty, clients: [shared, newClient('Lakeside')], business: 'Device biz', idealClient: 'Diners', setupDone: ['a'] },
    { ...empty, clients: [shared], business: 'Northstar Books', letterTemplate: 'device letter', setupDone: ['b'] },
  );
  expect(workspace.clients.map((c) => c.name)).toEqual(['Shared', 'Lakeside']);
  expect(workspace.business).toBe('Northstar Books');
  expect(workspace.idealClient).toBe('Diners');
  expect(workspace.setupDone.sort()).toEqual(['a', 'b']);
  expect(moved.size).toBe(2);
});

it('stops at the client limit and leaves the rest in My Practice', () => {
  const project = Array.from({ length: MAX_CLIENTS - 1 }, (_, i) => newClient(`P${i}`));
  const device = [newClient('First'), newClient('Second')];
  const { workspace, moved } = mergeWorkspaces({ ...empty, clients: device }, { ...empty, clients: project });
  expect(workspace.clients).toHaveLength(MAX_CLIENTS);
  expect([...moved]).toEqual([device[0].id]);
});

it('moves My Practice into the project and clears it, so the business has one tracker', () => {
  usePractice.setState({ clients: [newClient('Lakeside'), newClient('Acme')], business: 'My books' });
  usePractice.getState().add(newClient('Northstar lead'), 'biz');
  expect(usePractice.getState().moveDeviceRecordsTo('biz')).toBe(2);
  const project = useProjectStore.getState().getProject('biz')?.practiceWorkspace;
  expect(project?.clients.map((c) => c.name)).toEqual(['Northstar lead', 'Lakeside', 'Acme']);
  expect(project?.business).toBe('My books');
  expect(usePractice.getState().clients).toEqual([]);
  expect(usePractice.getState().business).toBe('');
});
