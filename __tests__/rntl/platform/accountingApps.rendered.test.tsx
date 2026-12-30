/** Windows: connecting Aera saves a local server with the right program line. The desktop host is the device boundary. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AccountingAppsCard } from '../../../src/mcp/AccountingAppsCard';
import { useMcpStore } from '../../../src/stores/mcpStore';

const host = globalThis as { atlasHost?: unknown };
afterEach(() => { delete host.atlasHost; useMcpStore.setState({ servers: [] }); });

it('connects Aera with the company file and shows the tools it offers', async () => {
  host.atlasHost = { ext: async (_name: string, req: { payload: { method: string } }) => (
    req.payload.method === 'tools/list' ? { result: { tools: [{ name: 'get_context', inputSchema: { type: 'object' } }] } } : { result: {} }) };
  const view = render(<AccountingAppsCard />);
  fireEvent.changeText(view.getByTestId('books-aera'), 'C:\\Apps\\aera\\');
  fireEvent.changeText(view.getByTestId('books-company'), 'C:\\Books\\example.aera');
  await act(async () => { fireEvent.press(view.getByTestId('books-connect-aera')); });

  expect(view.getByTestId('books-note').props.children).toBe('Aera books is connected. Ask the Accountant about it.');
  const [server] = useMcpStore.getState().servers;
  expect(server.args).toEqual(['-m', 'aera.mcp_server', 'C:\\Books\\example.aera']);
  expect(server.env).toEqual({ PYTHONPATH: 'C:\\Apps\\aera\\src' });
  expect(server.tools.map((t) => t.name)).toEqual(['get_context']);
});
