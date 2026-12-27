import { WORK_TOOL_SPECS } from '../../../src/services/tools/workToolSpecs';

it('describes read_receipt truthfully as a text-only tool that cannot read a receipt photo', () => {
  const spec = WORK_TOOL_SPECS.find((t) => t.id === 'read_receipt');
  expect(spec?.description).toMatch(/reads text only and cannot read images/);
  expect(spec?.description).toMatch(/OCR or vision reader/);
  expect(spec?.description).toMatch(/paste the printed receipt text/);
  expect(spec?.description).toMatch(/never guess a total/i);
  expect(spec?.description).not.toMatch(/write out the printed text you can read from the image/);
});
