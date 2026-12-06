/**
 * A new claim is compared with old claims too, not only the topic's newest ones. Real database; nothing is faked here except the
 * model boundary, which this test does not call.
 */
import { installRealSqlite } from '../../harness/sqliteFake';

const TOPIC = 'Tax rules';
const claim = (db: any, id: string, text: string) => db.saveCandidate({
  id, topic: TOPIC, question: 'What is the rule?', claimText: text, reportId: `r-${id}`, status: 'candidate', uncertainty: '', sources: [], citedNumbers: [], contextNumbers: [],
});

it('finds an old claim that conflicts with a new one even when many newer claims share its words', () => {
  installRealSqlite();
  const { learningKnowledgeDb: db } = require('../../../src/learning/knowledgeDb');
  claim(db, 'old', 'The standard deduction for a single filer is 13850 dollars.');
  for (let i = 0; i < 320; i++) claim(db, `new-${i}`, `The standard deduction for filer group ${i} is reviewed every year.`);

  const newest = db.knownClaims(TOPIC).map((k: { id: string }) => k.id);
  expect(newest).not.toContain('old');
  const sharing = db.knownClaimsSharing(TOPIC, 'The standard deduction for a single filer is 14600 dollars.').map((k: { id: string }) => k.id);
  expect(sharing).toContain('old');
});
