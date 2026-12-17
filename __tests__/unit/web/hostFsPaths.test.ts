import { norm, looksPercentEncoded } from '../../../web/src/host/paths';

describe('web host path normalising', () => {
  it('decodes a percent-encoded picker address', () => {
    expect(norm('file:///C:/Users/Alex/Documents/bank%20statement.txt')).toBe('/C:/Users/Alex/Documents/bank statement.txt');
  });

  it('keeps % signs that are part of a file name with spaces or accents', () => {
    expect(norm('file:///C:/Users/Alex/Q3 growth 100%25 target.pdf')).toBe('/C:/Users/Alex/Q3 growth 100%25 target.pdf');
    expect(norm('/C:/Users/Alex/Résumé %41.docx')).toBe('/C:/Users/Alex/Résumé %41.docx');
    expect(looksPercentEncoded('C:/a b/%20.txt')).toBe(false);
  });

  it('turns Windows separators into forward slashes and resolves dot segments', () => {
    expect(norm('C:\\Users\\Alex\\..\\Shared\\.\\notes.txt')).toBe('/C:/Users/Shared/notes.txt');
  });

  it('keeps a malformed percent sequence as written', () => {
    expect(norm('/docs/50%.txt')).toBe('/docs/50%.txt');
  });
});
