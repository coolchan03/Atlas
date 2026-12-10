jest.mock('../../../src/services/rag/retrieval', () => ({ retrievalService: { search: jest.fn() } }));
jest.mock('../../../src/atlasTools/offlineLibrary', () => ({ libraryToolAnswer: jest.fn() }));

import { checkDraftClaims } from '../../../src/writing/claimCheck';

const POLICY = 'A refund for a damaged parcel is paid within five working days. The warranty lasts 24 months from the date of purchase.';

describe('draft claim check', () => {
  it('tags a claim with a matching quote as supported, and quotes the passage sentence', () => {
    const [check] = checkDraftClaims('The warranty lasts 24 months from the date of purchase.', [{ name: 'policy.pdf', text: POLICY }]);
    expect(check).toMatchObject({ status: 'supported', source: 'policy.pdf', quote: 'The warranty lasts 24 months from the date of purchase.' });
  });
});
