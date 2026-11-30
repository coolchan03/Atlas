/** The AI's tools for mini-apps: build one (tested before it is saved), run one, and list them. */
import { useArtifacts } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { readApp, runApp, saveApp } from './apps';

const find = (id: unknown) => {
  const art = useArtifacts.getState().get(String(id ?? ''));
  const def = art?.kind === 'app' ? readApp(art) : null;
  if (!art || !def) throw new Error(`There is no mini-app with the id "${String(id)}". Use app_list to see them.`);
  return { art, def };
};

export const APP_TOOLS: ToolSpec[] = [
  { name: 'app_create', description: 'Build and save a mini-app the person can open and use: a form (inputs) that runs your JavaScript (it reads `input` and returns a value, with no file or network access) and shows the result through a template such as "Each pays {{share}}". It is saved only when its tests pass, so give at least one test.', tags: ['mini app', 'make an app', 'build an app', 'calculator', 'converter', 'planner', 'tracker', 'generator', 'create app', 'small tool', 'form'],
    input: { title: { type: 'string', description: 'The app name', required: true, maxLength: 60 }, description: { type: 'string', description: 'What it does', required: true, maxLength: 300 }, inputs: { type: 'object', description: 'Input name to type, such as {"bill": "number", "people": "integer"} (add ? for optional)', required: true }, code: { type: 'string', description: 'JavaScript that reads input and returns the result', required: true, maxLength: 20_000 }, template: { type: 'string', description: 'Result text with {{field}} placeholders', maxLength: 500 }, tests: { type: 'array', description: 'Each {input, expected}', required: true, items: { type: 'object', properties: { input: { type: 'object', required: true }, expected: { type: 'any', required: true } } } } },
    output: 'The app id and version, or what failed.', permissions: ['compute'],
    run: (a) => {
      const r = saveApp({ title: a.title, description: a.description, code: a.code, inputs: a.inputs, template: a.template, tests: a.tests });
      if (!r.ok) throw new Error(r.errors.join(' '));
      return { id: r.artifact.id, title: r.artifact.title, version: r.version, note: 'Saved. The person can open it from the workspace screen.' };
    } },
  { name: 'app_run', description: 'Run a saved mini-app on inputs and get its result and the text it shows the person.', tags: ['run app', 'use app', 'open app', 'mini app'],
    input: { id: { type: 'string', description: 'The app id', required: true }, input: { type: 'object', description: 'The inputs' } },
    output: 'The result value and the text shown.', permissions: ['compute'],
    run: (a) => { const { art, def } = find(a.id); useArtifacts.getState().open(art.id); const r = runApp(def, a.input ?? {}); if (!r.ok) throw new Error(r.error); return { value: r.value, text: r.text }; } },
  { name: 'app_list', description: 'List the mini-apps that have been saved, with what each does and takes.', tags: ['list apps', 'my apps', 'mini apps'],
    input: {}, output: 'Each app: id, title, description, inputs.', permissions: ['compute'],
    run: () => useArtifacts.getState().find({ kind: 'app' }).flatMap((art) => { const def = readApp(art); return def ? [{ id: art.id, title: art.title, description: def.description, inputs: Object.fromEntries(Object.entries(def.input).map(([k, s]) => [k, `${s.type}${s.required ? '' : '?'}`])) }] : []; }).slice(0, 30) },
];
