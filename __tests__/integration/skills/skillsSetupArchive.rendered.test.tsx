/** Audit A12/A13 UI: skill kind labels, bundled script text link, archive restore and retention summary. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('shows skill class and script link, and restores an archived skill from the Archive section', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useSkills.setState({
    skills: [{
      name: 'script-skill', description: 'Run a helper script.', body: 'Run scripts/fetch.py.', userInvocable: true, needs: [],
      license: 'MIT', enabled: false, addedAt: 1, resources: [{ name: 'scripts/fetch.py', text: 'import requests\nprint("demo only")' }],
    }],
    archived: [{ name: 'old-skill', description: 'An old helper.', body: 'Old steps.', userInvocable: true, needs: [], license: 'MIT', enabled: false, addedAt: 1, archivedAt: 2, archiveReason: 'manual' }],
    retention: { maxActive: 1, autoArchive: true }, lastArchiveNotice: null,
  });
  useAcceptanceStore.setState({ receipts: [] });

  const screen = render(React.createElement(SkillsScreen));
  expect(screen.getByTestId('skills-retention-summary').props.children.join('')).toMatch(/1 installed, 1 archived/);
  fireEvent.press(screen.getByTestId('skill-category-own'));
  expect(screen.getByTestId('skill-class-script-skill').props.children.join('')).toMatch(/Needs its own script/);
  fireEvent.press(screen.getByText(/^\/script-skill$/));
  expect(screen.getByTestId('skill-script-script-skill-0')).toBeTruthy();
  fireEvent.press(screen.getByTestId('skill-script-open-script-skill'));
  expect(screen.getByTestId('skill-script-text-script-skill').props.children).toMatch(/print\("demo only"\)/);

  fireEvent.press(screen.getByTestId('skills-archive-toggle'));
  expect(screen.getByTestId('skill-archived-old-skill')).toBeTruthy();
  // Active list is full, so restore explains why and keeps the archive entry.
  fireEvent.press(screen.getByTestId('skill-restore-old-skill'));
  expect(useSkills.getState().skills.map((s: { name: string }) => s.name)).toEqual(['script-skill']);
  fireEvent.press(screen.getByTestId('skills-retention-limit'));
  fireEvent.changeText(screen.getByTestId('skills-retention-limit'), '2');
  fireEvent.press(screen.getByTestId('skills-retention-apply'));
  fireEvent.press(screen.getByTestId('skill-restore-old-skill'));
  expect(useSkills.getState().skills.map((s: { name: string }) => s.name).sort()).toEqual(['old-skill', 'script-skill']);
  expect(useSkills.getState().archived).toEqual([]);
});

it('imports an exported skills JSON through the UI and records a skill readiness receipt', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const { SkillsScreen } = require('../../../src/skills/SkillsScreen');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useSkills.setState({
    skills: [{
      name: 'roundtrip-skill', description: 'A text recipe.', body: 'Write the steps clearly.', userInvocable: true, needs: [],
      license: 'MIT', enabled: true, addedAt: 1,
    }],
    archived: [], retention: { maxActive: 20, autoArchive: true }, lastArchiveNotice: null,
  });
  const exported = useSkills.getState().exportData();
  useSkills.setState({ skills: [], archived: [], retention: { maxActive: 20, autoArchive: true }, lastArchiveNotice: null });
  useAcceptanceStore.setState({ receipts: [] });

  const screen = render(React.createElement(SkillsScreen));
  fireEvent.press(screen.getByTestId('skills-import-toggle'));
  fireEvent.changeText(screen.getByTestId('skills-import-input'), exported);
  fireEvent.press(screen.getByTestId('skills-import-apply'));
  expect(useSkills.getState().skills.map((s: { name: string }) => s.name)).toEqual(['roundtrip-skill']);
  expect(String(screen.getByTestId('skills-import-notice').props.children)).toMatch(/Imported 1 skill/);

  fireEvent.press(screen.getByTestId('skill-category-own'));
  fireEvent.press(screen.getByText(/^\/roundtrip-skill$/));
  fireEvent.press(screen.getByTestId('skill-readiness-check-roundtrip-skill'));
  await waitFor(() => expect(String(screen.getByTestId('skill-readiness-result-roundtrip-skill').props.children)).toMatch(/Readiness receipt: not-applicable/));
  expect(useAcceptanceStore.getState().receipts.some((r: { kind: string; targetId: string }) => r.kind === 'skill' && r.targetId === 'roundtrip-skill')).toBe(true);
});

it('keeps an imported blocked skill switched off until its dependency is ready', () => {
  installNativeBoundary({ fs: true });
  const { useSkills } = require('../../../src/skills/skillsStore');
  useSkills.setState({ skills: [], archived: [], retention: { maxActive: 20, autoArchive: true }, lastArchiveNotice: null });
  const raw = JSON.stringify({
    schema: 'atlas-skills-export', version: 1, exportedAt: new Date(0).toISOString(),
    retention: { maxActive: 20, autoArchive: true },
    skills: [{
      name: 'blocked-import', description: 'Runs a bundled script.', body: 'Run scripts/fetch.py.',
      userInvocable: true, needs: [], license: 'MIT', enabled: true, addedAt: 1,
    }],
    archived: [],
  });
  const out = useSkills.getState().importData(raw);
  expect(out).toMatchObject({ ok: true, imported: 1 });
  expect(useSkills.getState().skills[0]).toMatchObject({ name: 'blocked-import', enabled: false });
});
