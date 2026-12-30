/** Turns a country written in words into its two-letter code, so a question about one country is never answered with another's figures. */
const CODES = `us:united states,usa,america,new mexico,us|gb:united kingdom,great britain,britain,england,northern ireland,uk|ca:canada|au:australia|nz:new zealand|ie:ireland|fr:france|de:germany|it:italy|es:spain|pt:portugal|nl:netherlands,holland|be:belgium|lu:luxembourg|ch:switzerland|at:austria|se:sweden|no:norway|dk:denmark|fi:finland|is:iceland|pl:poland|cz:czech republic,czechia|sk:slovakia|si:slovenia|hr:croatia|rs:serbia|hu:hungary|ro:romania|bg:bulgaria|gr:greece|ee:estonia|lv:latvia|lt:lithuania|ru:russia|ua:ukraine|tr:turkey|cn:china|hk:hong kong|jp:japan|kr:south korea,korea|kp:north korea|in:india|pk:pakistan|bd:bangladesh|lk:sri lanka|np:nepal|af:afghanistan|kz:kazakhstan|id:indonesia|vn:vietnam|th:thailand|my:malaysia|sg:singapore|ph:philippines|mm:myanmar|kh:cambodia|ir:iran|iq:iraq|il:israel|jo:jordan|lb:lebanon|sa:saudi arabia|ae:united arab emirates,uae|qa:qatar|kw:kuwait|om:oman|eg:egypt|ma:morocco|dz:algeria|tn:tunisia|ly:libya|sd:sudan|ss:south sudan|et:ethiopia|ke:kenya|ug:uganda|tz:tanzania|ng:nigeria|gh:ghana|ao:angola|za:south africa|mx:mexico|br:brazil|ar:argentina|cl:chile|co:colombia|pe:peru|ve:venezuela|ec:ecuador|bo:bolivia|py:paraguay|uy:uruguay|cu:cuba|jm:jamaica|do:dominican republic|gt:guatemala|cr:costa rica|pa:panama|wld:world,global,worldwide`;

const NAMES: Array<[name: string, code: string]> = CODES.split('|')
  .flatMap((entry) => { const [code, names] = entry.split(':'); return names.split(',').map((name): [string, string] => [name, code.toUpperCase()]); })
  .sort((a, b) => b[0].length - a[0].length);

/** Words a question about figures or holidays may carry besides the country. */
const OTHER_WORDS = new Set(('unemployment unemployed jobless gdp economy economic output population people inflation prices price cpi rate rates figures figure data public holiday holidays ' +
  'the a an of in for and is are was what how many much show me get give list latest current recent annual yearly this next last year country s').split(' '));

/** The country in the words: a capital two-letter code, a known name, or the United States when no place is named. */
export function countryCode(query: string): string {
  const text = ` ${query.toLowerCase().replace(/[^a-z]+/g, ' ')} `;
  const named = NAMES.find(([name]) => text.includes(` ${name} `));
  // A written-out name wins, so a query typed in capitals does not read "IN FRANCE" as India. "us" and "uk" are too
  // short for that: "show us FR inflation" is about France.
  if (named && named[0].length > 2) return named[1];
  const code = /\b([A-Z]{2})\b/.exec(query)?.[1];
  if (code) return code === 'UK' ? 'GB' : code;
  if (named) return named[1];
  const unknown = text.trim().split(' ').filter((word) => word && !OTHER_WORDS.has(word));
  if (unknown.length) throw new Error(`Name the country with its two-letter code, for example "FR inflation". "${unknown.join(' ')}" was not recognized.`);
  return 'US';
}
