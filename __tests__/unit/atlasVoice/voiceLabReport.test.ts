import { formatReport, type LabReport } from '../../../src/atlasVoice/voiceLab';

describe('voice lab report privacy', () => {
  it('uses the supplied sentence for analysis without copying it into the report', () => {
    const sentence = 'PRIVATE customer account number 123456';
    const report: LabReport = { referenceRate: 24000, folder: '/voice-lab', runs: [] };

    const output = formatReport(report, sentence, 'Local voice');

    expect(output).not.toContain(sentence);
    expect(output).toContain('Voice lab in Local voice');
  });
});
