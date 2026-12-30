/** Choosing files from another AI app lists what can come over and what cannot, then adds it with servers switched off. */
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { pick } from '@react-native-documents/picker';
import { ToolImportSection } from '../../../src/components/settings/ToolImportSection';
import { useSkills } from '../../../src/skills/skillsStore';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useMcpStore } from '../../../src/stores/mcpStore';
import { codexServers, planToolImport } from '../../../src/imports/toolImport';

jest.mock('../../../src/utils/resolvePickedFileUri', () => ({ resolvePickedFileUri: async (uri: string) => uri }));

const FILES: Record<string, string> = {
  'SKILL.md': '---\nname: invoice-helper\ndescription: Writes invoices\n---\nWrite a clear invoice.',
  'CLAUDE.md': 'Always answer in plain English.',
  'claude_desktop_config.json': '{ "mcpServers": { "books": { "url": "https://books.example.com/mcp" }, }, "hooks": {} } // note',
};

it('lists, then adds, the parts chosen from another app', async () => {
  (pick as jest.Mock).mockResolvedValue(Object.keys(FILES).map((name) => ({ name, uri: `/tmp/${name}` })));
  jest.spyOn(RNFS, 'stat').mockResolvedValue({ size: 100 } as never);
  jest.spyOn(RNFS, 'readFile').mockImplementation(async (p: string) => FILES[p.split('/').pop()!]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const view = render(<ToolImportSection />);
  fireEvent.press(view.getByTestId('tool-import-pick'));
  await waitFor(() => view.getByTestId('tool-import-add'));
  expect(view.getByTestId('tool-import-unsupported')).toBeTruthy();
  fireEvent.press(view.getByTestId('tool-import-add'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('3 added', expect.any(String)));
  expect(useSkills.getState().skills.some((s) => s.name === 'invoice-helper')).toBe(true);
  expect(useAgentStore.getState().agents.some((a) => a.systemPrompt === 'Always answer in plain English.')).toBe(true);
  expect(useMcpStore.getState().servers.find((s) => s.name === 'books')).toMatchObject({ enabled: false, status: 'new' });
});

it('reads Codex servers, commands and agents, and names what it leaves out', () => {
  const toml = '[mcp_servers.files]\ncommand = "npx"\nargs = ["-y",\n  "server"]\n[mcp_servers.files.env]\nROOT = "/data"\n';
  expect(codexServers(toml).files).toEqual({ command: 'npx', args: ['-y', 'server'], env: { ROOT: '/data' } });
  const plan = planToolImport([
    { path: '.claude/commands/standup.md', text: 'Summarise yesterday.' },
    { path: '.claude/agents/reviewer.md', text: '---\nname: reviewer\ndescription: Reviews work\n---\nReview it.' },
    { path: 'plugin/run.py', text: 'print(1)' },
  ]);
  expect(plan.items.map((i) => i.kind)).toEqual(['prompt', 'agent']);
  expect(plan.unsupported[0].why).toContain('not run');
});
