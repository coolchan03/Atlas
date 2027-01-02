/** Saving a new project once, retrying setup, and editing an existing project follow separate paths. */
import { newProjectInput, projectSaveFields, saveProjectFlow, type ProjectFormData } from '../../../src/screens/projectSave';
import { useProjectStore } from '../../../src/stores/projectStore';

const form: ProjectFormData = {
  name: '  Tax notes  ', description: '  ', iconName: '', iconImage: '', systemPrompt: '  Keep facts  ',
  allowLearningActivities: true, shareDocumentsWithChildren: false, shareContentWithParent: false,
  defaultAgentId: '', answerLength: 'normal', chatOverrides: {}, toolPreset: 'act',
};

const fields = () => projectSaveFields(form, 'general');

beforeEach(() => {
  useProjectStore.setState({ projects: [{ id: 'p', name: 'Tax notes' } as never] });
});

it('trims fields and leaves empty optional fields out of a new project input', () => {
  const saved = fields();
  expect(saved).toMatchObject({ name: 'Tax notes', description: '', systemPrompt: 'Keep facts', kind: 'general' });
  expect(newProjectInput(saved)).not.toHaveProperty('iconName');
  expect(newProjectInput(saved)).not.toHaveProperty('parentId');
  expect(newProjectInput(saved).name).toBe('Tax notes');
});

it('updates an edited project and leaves instead of creating another one', () => {
  const calls: string[] = [];
  const ops = {
    existingProjectId: 'existing', createdProjectId: null, setupState: null, fields: fields(),
    createProject: jest.fn(() => { calls.push('create'); return { id: 'new' }; }),
    updateProject: jest.fn(() => { calls.push('update'); }),
    markClean: jest.fn(() => { calls.push('clean'); }),
    onCreated: jest.fn(), retrySetup: jest.fn(), leaveNow: jest.fn(() => { calls.push('leave'); }),
  };
  saveProjectFlow(ops);
  expect(calls).toEqual(['update', 'leave']);
  expect(ops.updateProject).toHaveBeenCalledWith('existing', ops.fields);
  expect(ops.createProject).not.toHaveBeenCalled();
});

it('retries setup for an already-created project without creating a second project', () => {
  const ops = {
    existingProjectId: undefined, createdProjectId: null, setupState: { projectId: 'created' }, fields: fields(),
    createProject: jest.fn(), updateProject: jest.fn(), markClean: jest.fn(), onCreated: jest.fn(),
    retrySetup: jest.fn(), leaveNow: jest.fn(),
  };
  saveProjectFlow(ops);
  expect(ops.createProject).not.toHaveBeenCalled();
  expect(ops.updateProject).toHaveBeenCalledWith('created', ops.fields);
  expect(ops.markClean).toHaveBeenCalledTimes(1);
  expect(ops.retrySetup).toHaveBeenCalledWith('created');
});

it('creates a new project with a unique name and starts setup once', () => {
  const calls: string[] = [];
  const ops = {
    existingProjectId: undefined, createdProjectId: null, setupState: null, fields: fields(),
    createProject: jest.fn((input) => { calls.push(`create:${input.name}`); return { id: 'new-id' }; }),
    updateProject: jest.fn(), markClean: jest.fn(() => { calls.push('clean'); }),
    onCreated: jest.fn(() => { calls.push('created'); }), retrySetup: jest.fn(() => { calls.push('setup'); }),
    leaveNow: jest.fn(),
  };
  saveProjectFlow(ops);
  expect(ops.createProject).toHaveBeenCalledWith(expect.objectContaining({ name: 'Tax notes 2' }));
  expect(calls).toEqual(['create:Tax notes 2', 'created', 'clean', 'setup']);
  expect(ops.onCreated).toHaveBeenCalledWith('new-id');
  expect(ops.retrySetup).toHaveBeenCalledWith('new-id');
});
