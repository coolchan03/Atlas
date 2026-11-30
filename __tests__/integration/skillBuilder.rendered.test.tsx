/** Skill builder: describe a skill, the model drafts it, a bad draft is explained, the person tries it on examples (with the same note the chat adds), edits it, and adds it as a /command. */
import { installNativeBoundary, GB, MB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav }));

const DRAFT = '---\nname: manager-update\ndescription: Turn rough meeting notes into a short update for a manager.\n---\n1. Read the notes.\n2. Write three bullets: done, blocked, next.\n3. Keep it under 80 words.';

it('drafts a skill from a description, rejects a draft that is not a skill, tests it on examples, and adds it', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { useSkills } = require('../../src/skills/skillsStore');
  const { SkillBuilderScreen } = require('../../src/skills/SkillBuilderScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * MB);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * MB })], activeModelId: 'llm' });
  useSkills.setState({ skills: [] });
  const view = rtl.render(React.createElement(SkillBuilderScreen));
  rtl.fireEvent.changeText(view.getByTestId('builder-wish'), 'turn my rough meeting notes into a short update for my manager');

  boundary.llama!.scriptCompletion({ text: 'Sure! Here is how you could do it, in a few ways.' });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('builder-write')); });
  expect((await view.findByTestId('builder-error')).props.children).toMatch(/did not write a skill in the right format/);
  expect(view.queryByTestId('builder-draft')).toBeNull();

  boundary.llama!.scriptCompletion({ text: DRAFT });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('builder-write')); });
  expect((await view.findByTestId('builder-ready')).props.children.join('')).toMatch(/Use it with \/manager-update/);
  expect(view.getByTestId('builder-text').props.value).toBe(DRAFT);

  // The model's answer to the example is shown; the example is what was typed.
  boundary.llama!.scriptCompletion({ text: '- Done: launch plan\n- Blocked: budget\n- Next: review' });
  rtl.fireEvent.changeText(view.getByTestId('builder-examples'), 'launch plan done, waiting on budget, review next week');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('builder-test')); });
  await rtl.waitFor(() => expect(view.getByTestId('builder-trial')).toBeTruthy());
  expect(view.getByText(/Blocked: budget/)).toBeTruthy();
  expect(view.getByText('You: launch plan done, waiting on budget, review next week')).toBeTruthy();
  // The request that reached the model carried the skill's instructions exactly as the chat adds them.
  const sent = JSON.stringify(boundary.llama!.calls.completion.at(-1));
  expect(sent).toMatch(/SKILL \\"manager-update\\"/);
  expect(sent).toMatch(/Write three bullets: done, blocked, next/);

  // Editing it into something that is not a skill stops it from being added; fixing it brings the button back.
  rtl.fireEvent.changeText(view.getByTestId('builder-text'), 'no header here');
  expect(view.getByTestId('builder-invalid')).toBeTruthy();
  expect(view.queryByTestId('builder-add')).toBeNull();
  rtl.fireEvent.changeText(view.getByTestId('builder-text'), DRAFT.replace('under 80 words', 'under 60 words'));
  rtl.fireEvent.press(view.getByTestId('builder-add'));
  expect(useSkills.getState().skills).toHaveLength(1);
  expect(useSkills.getState().skills[0]).toMatchObject({ name: 'manager-update', enabled: true });
  expect(useSkills.getState().skills[0].body).toMatch(/under 60 words/);
  expect(mockNav.goBack).toHaveBeenCalled();
}, 60000);
