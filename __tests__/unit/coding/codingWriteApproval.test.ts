import { approveCodingWrites, clearCodingWriteApprovals, takeCodingWriteApproval } from '../../../src/coding/codingWriteApproval';

beforeEach(() => clearCodingWriteApprovals());

it('one approval covers one coding task run, and nothing is approved without a mark', () => {
  expect(takeCodingWriteApproval()).toBe(false);
  approveCodingWrites();
  expect(takeCodingWriteApproval()).toBe(true);
  expect(takeCodingWriteApproval()).toBe(false);
});

it('two tasks approved in one reply each get their own mark', () => {
  approveCodingWrites();
  approveCodingWrites();
  expect(takeCodingWriteApproval()).toBe(true);
  expect(takeCodingWriteApproval()).toBe(true);
  expect(takeCodingWriteApproval()).toBe(false);
});
