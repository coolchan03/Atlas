/**
 * Agent Lab UI (AG13, AG14): the lab shows the agent's sample workflow with its required tools and
 * a run control, and lists each memory with provenance, retention and approve/delete controls.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

describe('AgentLabPanel workflows and memory review', () => {
  beforeEach(() => {
    installNativeBoundary({ fs: true });
    const { useAgentStore } = require('../../../src/stores/agentStore');
    useAgentStore.setState({
      agents: [
        {
          id: 'accountant', name: 'Accountant', systemPrompt: 'You are the accountant.', labRuns: [],
          memoryRecords: [
            { id: 'm1', agentId: 'accountant', text: 'Client uses accrual accounting', provenance: 'user', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), approved: true, retentionDays: 90, sync: true },
            { id: 'm2', agentId: 'accountant', text: 'Draft: bank fee is 12 dollars', provenance: 'tool', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), approved: false, protected: true },
          ],
        },
        { id: 'plain-agent', name: 'Plain', systemPrompt: 'Just a helper.', labRuns: [] },
      ],
    });
  });

  it('shows the sample workflow with required tools and prerequisites', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { AgentLabPanel } = require('../../../src/components/AgentLabPanel');
    const screen = render(React.createElement(AgentLabPanel, { agentId: 'accountant' }));
    expect(screen.getByTestId('lab-workflow')).toBeTruthy();
    expect(screen.getByTestId('lab-workflow')).toHaveTextContent(/Sample workflow:/);
    expect(screen.getByTestId('lab-workflow')).toHaveTextContent(/Required tools:/);
    expect(screen.getByTestId('lab-run-workflow')).toBeTruthy();
    const plain = render(React.createElement(AgentLabPanel, { agentId: 'plain-agent' }));
    expect(plain.queryByTestId('lab-workflow')).toBeNull();
  });

  it('shows provenance and retention, and approves, deletes and exports sync-ready memories', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentLabPanel } = require('../../../src/components/AgentLabPanel');
    const { useAgentStore } = require('../../../src/stores/agentStore');
    const screen = render(React.createElement(AgentLabPanel, { agentId: 'accountant' }));

    expect(screen.getByTestId('lab-memory-0')).toHaveTextContent(/Client uses accrual accounting/);
    expect(screen.getByTestId('lab-memory-0')).toHaveTextContent(/Told by you/);
    expect(screen.getByTestId('lab-memory-0')).toHaveTextContent(/90 days/);
    expect(screen.getByTestId('lab-memory-0')).toHaveTextContent(/approved/);
    expect(screen.getByTestId('lab-memory-1')).toHaveTextContent(/Saved by a tool/);
    expect(screen.getByTestId('lab-memory-1')).toHaveTextContent(/waiting for approval/);
    expect(screen.getByTestId('lab-memory-1')).toHaveTextContent(/never shared/);

    fireEvent.press(screen.getByTestId('lab-memory-approve-1'));
    expect(useAgentStore.getState().agents.find((a: { id: string }) => a.id === 'accountant')!.memoryRecords!.find((r: { id: string }) => r.id === 'm2')!.approved).toBe(true);

    fireEvent.press(screen.getByTestId('lab-memory-delete-1'));
    const left = useAgentStore.getState().agents.find((a: { id: string }) => a.id === 'accountant')!.memoryRecords!;
    expect(left.map((record: { id: string }) => record.id)).toEqual(['m1']);
    expect(screen.getByTestId('lab-memory-sync')).toBeTruthy();
  });
});
