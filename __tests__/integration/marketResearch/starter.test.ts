/** S3-02 Market Research starter lifecycle: offered once, hidden safely, restored on request, never recreated after a hand delete. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNFS from 'react-native-fs';

const mockIndexDocument = jest.fn((_params: unknown) => Promise.resolve());
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    indexDocument: (params: unknown) => mockIndexDocument(params),
    deleteProjectDocuments: jest.fn(() => Promise.resolve()),
    getDocumentsByProject: jest.fn(() => Promise.resolve([])),
  },
}));

import { useProjectStore } from '../../../src/stores/projectStore';
import { useChatStore } from '../../../src/stores/chatStore';
import {
  MARKET_RESEARCH_PROJECT_ID,
  MARKET_RESEARCH_PROTOCOL_FILE,
  MARKET_RESEARCH_PROTOCOL_STEPS,
} from '../../../src/marketResearch/template';
import {
  MARKET_RESEARCH_STARTER_KEY,
  ensureMarketResearchStarter,
  hideMarketResearchStarter,
  isMarketResearchStarterHidden,
  isStarterProjectArchived,
  readMarketResearchStarterState,
  resetMarketResearchStarter,
  restoreMarketResearchStarter,
} from '../../../src/marketResearch/starter';

const starter = (): any => useProjectStore.getState().projects.find((p) => p.id === MARKET_RESEARCH_PROJECT_ID);

beforeEach(async () => {
  await AsyncStorage.clear();
  useProjectStore.setState({ projects: [] });
  useChatStore.setState({ conversations: [] });
  (RNFS.writeFile as jest.Mock).mockClear();
  (RNFS.mkdir as jest.Mock).mockClear();
  mockIndexDocument.mockReset();
  mockIndexDocument.mockResolvedValue(undefined);
});

describe('Market Research starter project', () => {
  it('creates one project with the protocol, notes and manifest instructions, and writes the starter documents', async () => {
    const first = await ensureMarketResearchStarter();
    expect(first).toEqual({ status: 'created', projectId: MARKET_RESEARCH_PROJECT_ID });
    const project = starter();
    expect(project).toMatchObject({
      id: MARKET_RESEARCH_PROJECT_ID,
      name: 'Market Research',
      kind: 'research',
      iconName: 'trending-up',
      citeBooks: true,
      verifiedAnswers: true,
    });
    expect(project.description).toMatch(/paper/i);
    expect(MARKET_RESEARCH_PROTOCOL_STEPS).toHaveLength(4);
    expect(project.systemPrompt).toMatch(/make the person record: the hypothesis, a testable prediction/i);
    expect(project.systemPrompt).toMatch(/time-ordered split/i);
    expect(project.systemPrompt).toMatch(/future data/i);
    expect(project.systemPrompt).toMatch(/No broker connection/i);
    expect(project.systemPrompt).toMatch(/failed hypothesis is a valid result/i);

    const written = (RNFS.writeFile as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(written.some((p) => p.endsWith('/project_market-research-starter/Research notes.md'))).toBe(true);
    expect(written.some((p) => p.endsWith(`/project_market-research-starter/${MARKET_RESEARCH_PROTOCOL_FILE}`))).toBe(true);
    expect(mockIndexDocument).toHaveBeenCalledWith(expect.objectContaining({ projectId: MARKET_RESEARCH_PROJECT_ID, fileName: MARKET_RESEARCH_PROTOCOL_FILE }));
    const saved = await readMarketResearchStarterState();
    expect(saved).toMatchObject({ enabled: true, installed: true });
    expect(JSON.parse((await AsyncStorage.getItem(MARKET_RESEARCH_STARTER_KEY))!)).toMatchObject({ enabled: true, installed: true });

    const second = await ensureMarketResearchStarter();
    expect(second).toEqual({ status: 'existing', projectId: MARKET_RESEARCH_PROJECT_ID });
    expect(useProjectStore.getState().projects.filter((p) => p.id === MARKET_RESEARCH_PROJECT_ID)).toHaveLength(1);
    expect((RNFS.writeFile as jest.Mock).mock.calls).toHaveLength(written.length);
  });

  it('hides by archiving, keeps the project and its data, skips later starts, then restores the same project', async () => {
    await ensureMarketResearchStarter({ writeDocs: false });
    useProjectStore.getState().updateProject(MARKET_RESEARCH_PROJECT_ID, { name: 'My edited research' });
    const before = starter();
    (RNFS.writeFile as jest.Mock).mockClear();

    await hideMarketResearchStarter();
    expect(starter()).toMatchObject({ id: MARKET_RESEARCH_PROJECT_ID, name: 'My edited research', isArchived: true });
    expect(starter().createdAt).toBe(before.createdAt);
    expect(isStarterProjectArchived()).toBe(true);
    expect(await isMarketResearchStarterHidden()).toBe(true);
    expect((await readMarketResearchStarterState())).toMatchObject({ enabled: false, installed: true });

    expect(await ensureMarketResearchStarter()).toEqual({ status: 'hidden', projectId: null });
    expect(starter().isArchived).toBe(true);
    expect(useProjectStore.getState().projects.filter((p) => p.id === MARKET_RESEARCH_PROJECT_ID)).toHaveLength(1);
    expect(RNFS.writeFile).not.toHaveBeenCalled();

    const restored = await restoreMarketResearchStarter();
    expect(restored).toEqual({ status: 'existing', projectId: MARKET_RESEARCH_PROJECT_ID });
    expect(starter()).toMatchObject({ name: 'My edited research' });
    expect(starter().isArchived).toBe(false);
    expect(await isMarketResearchStarterHidden()).toBe(false);
    expect(RNFS.writeFile).not.toHaveBeenCalled();
  });

  it('does not recreate a starter the person deleted by hand', async () => {
    await ensureMarketResearchStarter({ writeDocs: false });
    useProjectStore.getState().deleteProject(MARKET_RESEARCH_PROJECT_ID);
    expect(starter()).toBeUndefined();
    expect(await ensureMarketResearchStarter()).toEqual({ status: 'deleted', projectId: null });
    expect(starter()).toBeUndefined();
    expect(await ensureMarketResearchStarter()).toEqual({ status: 'deleted', projectId: null });
    expect(await readMarketResearchStarterState()).toMatchObject({ enabled: true, installed: true });
  });

  it('restores a fresh starter when the hidden project no longer exists, because the person asked for it', async () => {
    await ensureMarketResearchStarter({ writeDocs: false });
    await hideMarketResearchStarter();
    useProjectStore.getState().deleteProject(MARKET_RESEARCH_PROJECT_ID);
    expect(starter()).toBeUndefined();
    const restored = await restoreMarketResearchStarter();
    expect(restored).toEqual({ status: 'created', projectId: MARKET_RESEARCH_PROJECT_ID });
    expect(starter()).toMatchObject({ id: MARKET_RESEARCH_PROJECT_ID });
    expect(starter().isArchived).toBeFalsy();
    expect(await isMarketResearchStarterHidden()).toBe(false);
  });

  it('adopts an existing starter project (for example after a restore) without a duplicate or hidden state', async () => {
    await AsyncStorage.setItem(MARKET_RESEARCH_STARTER_KEY, JSON.stringify({ enabled: false, installed: true, updatedAt: 'x' }));
    useProjectStore.getState().createProject({ name: 'Market Research', description: 'old', systemPrompt: '', kind: 'research', iconName: 'trending-up' });
    // The created project has a random id; an imported starter keeps the stable id.
    useProjectStore.setState({ projects: [{ ...starter(), id: MARKET_RESEARCH_PROJECT_ID, isArchived: true }] as any });
    expect(await ensureMarketResearchStarter()).toEqual({ status: 'hidden', projectId: null });
    expect(starter().isArchived).toBe(true);

    await AsyncStorage.clear();
    useProjectStore.setState({ projects: [{ ...starter(), id: MARKET_RESEARCH_PROJECT_ID, isArchived: true }] as any });
    expect(await ensureMarketResearchStarter({ writeDocs: false })).toEqual({ status: 'existing', projectId: MARKET_RESEARCH_PROJECT_ID });
    expect(starter().isArchived).toBe(false);
    expect(useProjectStore.getState().projects).toHaveLength(1);
    expect(await readMarketResearchStarterState()).toMatchObject({ enabled: true, installed: true });
  });

  it('still creates the project when starter notes cannot be written, and keeps the starter in normal project storage', async () => {
    (RNFS.writeFile as jest.Mock).mockRejectedValue(new Error('disk full'));
    mockIndexDocument.mockRejectedValue(new Error('index failed'));
    const result = await ensureMarketResearchStarter();
    expect(result).toEqual({ status: 'created', projectId: MARKET_RESEARCH_PROJECT_ID });
    expect(starter()).toMatchObject({ name: 'Market Research', kind: 'research' });
    expect(await readMarketResearchStarterState()).toMatchObject({ enabled: true, installed: true });
  });

  it('hiding before the starter was ever offered keeps it hidden, and a reset offers it again', async () => {
    await hideMarketResearchStarter();
    expect(await ensureMarketResearchStarter()).toEqual({ status: 'hidden', projectId: null });
    expect(starter()).toBeUndefined();
    await resetMarketResearchStarter();
    expect(await ensureMarketResearchStarter({ writeDocs: false })).toEqual({ status: 'created', projectId: MARKET_RESEARCH_PROJECT_ID });
  });
});
