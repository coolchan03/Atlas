import { WORK_TOOL_SPECS } from '../../../src/services/tools/workToolSpecs';

it('tells the model to transcribe an attached receipt photo before reading it', () => {
  const spec = WORK_TOOL_SPECS.find((t) => t.id === 'read_receipt');
  expect(spec?.description).toMatch(/photo of a receipt/);
  expect(spec?.description).toMatch(/do not guess/i);
});
