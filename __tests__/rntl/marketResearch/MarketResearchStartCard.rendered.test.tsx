/** S3-02 Market Research start card: links, protocol reminder, hide confirm and restore, readable touch targets. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGo = jest.fn();
jest.mock('../../../src/shell/destinations', () => ({ go: (...args: unknown[]) => mockGo(...args) }));

const mockIndexDocument = jest.fn((_params: unknown) => Promise.resolve());
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    indexDocument: (params: unknown) => mockIndexDocument(params),
    deleteProjectDocuments: jest.fn(() => Promise.resolve()),
    getDocumentsByProject: jest.fn(() => Promise.resolve([])),
  },
}));

import { MarketResearchStartCard } from '../../../src/marketResearch/MarketResearchStartCard';
import { MARKET_RESEARCH_PROJECT_ID } from '../../../src/marketResearch/template';
import {
  MARKET_RESEARCH_STARTER_KEY,
  ensureMarketResearchStarter,
  isMarketResearchStarterHidden,
  readMarketResearchStarterState,
} from '../../../src/marketResearch/starter';
import { useProjectStore } from '../../../src/stores/projectStore';

const starter = (): any => useProjectStore.getState().projects.find((p) => p.id === MARKET_RESEARCH_PROJECT_ID);

beforeEach(async () => {
  await AsyncStorage.clear();
  useProjectStore.setState({ projects: [] });
  mockGo.mockClear();
  mockIndexDocument.mockReset();
  mockIndexDocument.mockResolvedValue(undefined);
});

describe('MarketResearchStartCard', () => {
  it('shows the protocol reminder and opens each existing tool at the right screen', async () => {
    const view = render(<MarketResearchStartCard projectId={MARKET_RESEARCH_PROJECT_ID} />);
    await waitFor(() => expect(view.getByTestId('market-research-link-hypothesis')).toBeTruthy());
    expect(view.getByTestId('market-research-card')).toBeTruthy();
    expect(view.getByTestId('market-research-protocol')).toBeTruthy();
    expect(view.getByText(/before you look at results/i)).toBeTruthy();
    expect(view.getAllByText(/Paper only/i).length).toBeGreaterThan(0);

    fireEvent.press(view.getByTestId('market-research-link-hypothesis'));
    expect(mockGo).toHaveBeenLastCalledWith('HypothesisLab', { projectId: MARKET_RESEARCH_PROJECT_ID });
    fireEvent.press(view.getByTestId('market-research-link-statistics'));
    expect(mockGo).toHaveBeenLastCalledWith('Statistics', undefined);
    fireEvent.press(view.getByTestId('market-research-link-data'));
    expect(mockGo).toHaveBeenLastCalledWith('DocumentsData', { tab: 'sheet' });
    fireEvent.press(view.getByTestId('market-research-link-notebook'));
    expect(mockGo).toHaveBeenLastCalledWith('CodeSandbox', undefined);
    fireEvent.press(view.getByTestId('market-research-link-reports'));
    expect(mockGo).toHaveBeenLastCalledWith('Presentations', undefined);
    fireEvent.press(view.getByTestId('market-research-link-saved'));
    expect(mockGo).toHaveBeenLastCalledWith('Artifacts', { projectId: MARKET_RESEARCH_PROJECT_ID });
    fireEvent.press(view.getByTestId('market-research-link-notes'));
    expect(mockGo).toHaveBeenLastCalledWith('KnowledgeBase', { projectId: MARKET_RESEARCH_PROJECT_ID });

    const link = view.getByTestId('market-research-link-hypothesis');
    expect(link.props.accessibilityRole).toBe('button');
    expect(link.props.accessibilityLabel).toMatch(/Hypothesis Lab/);
    expect(link.props.style).toMatchObject({ minHeight: 48 });
  });

  it('without a project id opens shared tools, project artifacts unscoped and the Knowledge hub', async () => {
    const view = render(<MarketResearchStartCard embedded />);
    await waitFor(() => expect(view.getByTestId('market-research-link-saved')).toBeTruthy());
    expect(view.queryByText('Market Research')).toBeNull();
    fireEvent.press(view.getByTestId('market-research-link-saved'));
    expect(mockGo).toHaveBeenLastCalledWith('Artifacts', undefined);
    fireEvent.press(view.getByTestId('market-research-link-notes'));
    expect(mockGo).toHaveBeenLastCalledWith('KnowledgeLibrary', undefined);
    fireEvent.press(view.getByTestId('market-research-link-hypothesis'));
    expect(mockGo).toHaveBeenLastCalledWith('HypothesisLab', undefined);
  });

  it('asks before hiding, keeps the project archived, and restores it from the hidden card', async () => {
    await ensureMarketResearchStarter({ writeDocs: false });
    const view = render(<MarketResearchStartCard projectId={MARKET_RESEARCH_PROJECT_ID} />);
    await waitFor(() => expect(view.getByTestId('market-research-hide')).toBeTruthy());
    fireEvent.press(view.getByTestId('market-research-hide'));
    expect(view.getByTestId('market-research-confirm')).toBeTruthy();
    expect(starter().isArchived).toBeFalsy();

    fireEvent.press(view.getByTestId('market-research-confirm-cancel'));
    expect(view.queryByTestId('market-research-confirm')).toBeNull();
    expect(starter().isArchived).toBeFalsy();

    fireEvent.press(view.getByTestId('market-research-hide'));
    fireEvent.press(view.getByTestId('market-research-confirm-hide'));
    await waitFor(() => expect(view.getByTestId('market-research-hidden')).toBeTruthy());
    expect(starter()).toBeTruthy();
    expect(starter().isArchived).toBe(true);
    expect(await isMarketResearchStarterHidden()).toBe(true);
    expect(view.getByTestId('market-research-status').props.children).toMatch(/chats, files and notes are kept/i);
    expect(view.getByTestId('market-research-restore').props.accessibilityLabel).toMatch(/Restore Market Research starter project/);
    expect(view.getByTestId('market-research-restore').props.style).toMatchObject({ minHeight: 48 });

    fireEvent.press(view.getByTestId('market-research-restore'));
    await waitFor(() => expect(view.getByTestId('market-research-link-hypothesis')).toBeTruthy());
    expect(starter().isArchived).toBe(false);
    expect(await isMarketResearchStarterHidden()).toBe(false);
    expect(view.getByTestId('market-research-status').props.children).toMatch(/is back/i);
  });

  it('opens already in the hidden state when the starter was hidden earlier', async () => {
    await AsyncStorage.setItem(MARKET_RESEARCH_STARTER_KEY, JSON.stringify({ enabled: false, installed: true, updatedAt: 'x' }));
    const view = render(<MarketResearchStartCard />);
    await waitFor(() => expect(view.getByTestId('market-research-hidden')).toBeTruthy());
    expect(view.queryByTestId('market-research-link-hypothesis')).toBeNull();
    expect(await readMarketResearchStarterState()).toMatchObject({ enabled: false });
  });
});
