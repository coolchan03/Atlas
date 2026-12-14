/**
 * Categories for a small-business client's bank lines, and the first guess for each line. The chart is a plain list the
 * person can edit per client; the guess only ever picks a name that is on that client's chart. A guess is a guess: the
 * person's own correction, remembered for the client, is what turns it into a rule. Pure.
 */
import type { Direction } from './readStatement';

/** The starting chart for a new client, close to the lines of a Schedule C. The person can rename, add or remove any of them. */
export const DEFAULT_CHART: string[] = [
  'Sales / income',
  'Interest income',
  'Refunds and returns',
  "Owner's contributions",
  "Owner's draws",
  'Transfer between accounts',
  'Loan proceeds',
  'Loan payment',
  'Advertising',
  'Bank fees',
  'Car and truck expense',
  'Fuel / gas',
  'Contract labor',
  'Cost of goods sold',
  'Dues and subscriptions',
  'Equipment',
  'Insurance',
  'Interest expense',
  'Meals',
  'Office supplies',
  'Payroll',
  'Phone and internet',
  'Postage and shipping',
  'Professional fees',
  'Rent',
  'Repairs and maintenance',
  'Software',
  'Supplies',
  'Taxes and licenses',
  'Travel',
  'Utilities',
  'Uncategorized',
];

export const UNCATEGORIZED = 'Uncategorized';

/** A chart typed or pasted by the person, one category per line or separated by commas. Duplicates and blanks are dropped. */
export function parseChart(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  if (!seen.has(UNCATEGORIZED.toLowerCase())) out.push(UNCATEGORIZED);
  return out.slice(0, 120);
}

interface Rule { test: RegExp; category: string; direction?: Direction; sure: boolean }

/**
 * What a description most likely is. "sure" means the name says it plainly (a fuel brand, a bank fee); it is still shown
 * as a guess until the person confirms it. Rules are tried in order and the first that fits the direction wins.
 */
const RULES: Rule[] = [
  { test: /\b(TRANSFER|XFER)\b.*\b(TO|FROM)\b.*\b(CHK|CHECKING|SAV|SAVINGS|ACCT|ACCOUNT|X{2,}\d{4}|\*\d{4})\b|\bTRANSFER (TO|FROM) ACCOUNT\b/, category: 'Transfer between accounts', sure: false },
  { test: /\b(SERVICE|MAINTENANCE|MONTHLY|OVERDRAFT|NSF|WIRE|ATM|FOREIGN TRANSACTION|STOP PAYMENT)\s+(FEE|CHARGE|CHG)\b|\bBANK FEE\b/, category: 'Bank fees', direction: 'out', sure: true },
  { test: /\bINTEREST\s+(PAID|EARNED|PAYMENT|CREDIT)\b|\bBANK INTEREST\b/, category: 'Interest income', direction: 'in', sure: true },
  { test: /\b(SHELL|EXXON|MOBIL|CHEVRON|CIRCLE K|SUNOCO|VALERO|MARATHON|SPEEDWAY|QUIKTRIP|WAWA|SHEETZ|CASEY'?S|LOVE'?S|PILOT|FLYING J|ARCO|CITGO|CONOCO|PHILLIPS 66|SINCLAIR|KWIK TRIP|RACETRAC|MURPHY USA|BP)\b|\bFUEL\b|\bGAS STATION\b/, category: 'Fuel / gas', direction: 'out', sure: true },
  { test: /\b(AUTOZONE|O'?REILLY|NAPA|ADVANCE AUTO|JIFFY LUBE|VALVOLINE|FIRESTONE|DISCOUNT TIRE|PEP BOYS|MIDAS|DMV|CAR WASH|PARKING|PARKMOBILE|TOLL|E-?ZPASS|SUNPASS|TIRES?)\b/, category: 'Car and truck expense', direction: 'out', sure: true },
  { test: /\b(GUSTO|ADP|PAYCHEX|PAYROLL)\b/, category: 'Payroll', direction: 'out', sure: true },
  { test: /\b(GUSTO|ADP|PAYCHEX|PAYROLL|DIRECT DEP)\b/, category: 'Sales / income', direction: 'in', sure: false },
  { test: /\b(IRS|USATAXPYMT|EFTPS|FRANCHISE TAX|DEPT OF REVENUE|DEPARTMENT OF REVENUE|STATE TAX|SALES TAX|SECRETARY OF STATE|LICENSE)\b/, category: 'Taxes and licenses', direction: 'out', sure: true },
  { test: /\b(GEICO|STATE FARM|PROGRESSIVE|ALLSTATE|NATIONWIDE|LIBERTY MUTUAL|FARMERS INS|INSURANCE|INS PREM)\b/, category: 'Insurance', direction: 'out', sure: true },
  { test: /\b(USPS|UPS|FEDEX|STAMPS\.COM|SHIPSTATION|PIRATE ?SHIP)\b/, category: 'Postage and shipping', direction: 'out', sure: true },
  { test: /\b(STAPLES|OFFICE DEPOT|OFFICEMAX)\b/, category: 'Office supplies', direction: 'out', sure: true },
  { test: /\b(GOOGLE ADS|META \(FACEBOOK\)|FACEBK|YELP|NEXTDOOR|ADVERTIS|MAILCHIMP|CONSTANT CONTACT)\b|\bMETA\b/, category: 'Advertising', direction: 'out', sure: true },
  { test: /\b(ADOBE|GOOGLE WORKSPACE|MICROSOFT|INTUIT|QUICKBOOKS|XERO|ZOOM|DROPBOX|CANVA|SLACK|GITHUB|OPENAI|ANTHROPIC|SQUARESPACE|WIX|GODADDY|SHOPIFY|NOTION|DOCUSIGN|CALENDLY|HUBSPOT|APPLE)\b/, category: 'Software', direction: 'out', sure: false },
  { test: /\b(VERIZON|AT&T|T-MOBILE|XFINITY|COMCAST|SPECTRUM|COX COMM|FRONTIER|CENTURYLINK|GOOGLE FI)\b/, category: 'Phone and internet', direction: 'out', sure: true },
  { test: /\b(ELECTRIC|ENERGY|POWER CO|WATER|SEWER|GAS CO|UTILIT|DUKE ENERGY|PG&E|CON ED|XCEL)\b/, category: 'Utilities', direction: 'out', sure: false },
  { test: /\b(STARBUCKS|MCDONALD'?S|CHICK-FIL-A|DOORDASH|UBER EATS|GRUBHUB|CAFE|COFFEE|PIZZA|PIZZERIA|GRILL|DINER|DELI|BAKERY|RESTAURANT|TACO|BURGER|SUBWAY|CHIPOTLE|PANERA|DUNKIN|WENDY'?S|BBQ|PUB|TAVERN|STEAKHOUSE|SUSHI|KITCHEN)\b/, category: 'Meals', direction: 'out', sure: false },
  { test: /\b(DELTA AIR|UNITED AIR|SOUTHWEST|AMERICAN AIR|ALASKA AIR|JETBLUE|SPIRIT AIR|FRONTIER AIR|MARRIOTT|HILTON|HYATT|HOLIDAY INN|HOTEL|MOTEL|AIRBNB|EXPEDIA|BOOKING\.COM|HERTZ|ENTERPRISE RENT|AVIS|BUDGET RENT|LYFT|UBER)\b/, category: 'Travel', direction: 'out', sure: false },
  { test: /\b(HOME DEPOT|LOWE'?S|ACE HARDWARE|MENARDS|PLUMBING|HARDWARE)\b/, category: 'Repairs and maintenance', direction: 'out', sure: false },
  { test: /\b(AMAZON|WALMART|COSTCO|TARGET|SAM'?S CLUB)\b/, category: 'Supplies', direction: 'out', sure: false },
  { test: /\b(NETFLIX|SPOTIFY|HULU|DISNEY|AMAZON PRIME|PRIME VIDEO|PATREON|MEMBERSHIP|DUES)\b/, category: 'Dues and subscriptions', direction: 'out', sure: false },
  { test: /\b(RENT|LEASE|PROPERTY MGMT|PROPERTY MANAGEMENT|APARTMENTS?)\b/, category: 'Rent', direction: 'out', sure: false },
  { test: /\b(LOAN|SBA|LENDING|FUNDING)\b.*\b(PMT|PAYMENT|PYMT)\b|\b(LOAN|SBA)\s+(PMT|PAYMENT)\b/, category: 'Loan payment', direction: 'out', sure: false },
  { test: /\b(LOAN|SBA|LENDING|FUNDING)\b/, category: 'Loan proceeds', direction: 'in', sure: false },
  { test: /\b(CPA|ATTORNEY|LAW OFFICE|LEGAL|ACCOUNTING|BOOKKEEPING|CONSULTING)\b/, category: 'Professional fees', direction: 'out', sure: false },
  { test: /\b(UPWORK|FIVERR|CONTRACTOR)\b/, category: 'Contract labor', direction: 'out', sure: false },
  { test: /\bATM\b.*\b(WITHDRAW|WDL|CASH)|\bATM CASH\b/, category: "Owner's draws", direction: 'out', sure: false },
  { test: /\b(REFUND|RETURN|REVERSAL|CHARGEBACK CREDIT)\b/, category: 'Refunds and returns', direction: 'in', sure: false },
  { test: /\b(STRIPE|SQUARE|PAYPAL|SHOPIFY|CLOVER|TOAST|INVOICE|CUSTOMER|MOBILE DEPOSIT|REMOTE DEPOSIT|DEPOSIT)\b/, category: 'Sales / income', direction: 'in', sure: false },
];

export interface CategoryGuess { category: string; sure: boolean }

/** The category on `chart` with this name, ignoring case and spacing, or undefined. */
export function onChart(chart: string[], name: string): string | undefined {
  const want = name.toLowerCase().replace(/\s+/g, ' ').trim();
  return chart.find((c) => c.toLowerCase().replace(/\s+/g, ' ').trim() === want);
}

/**
 * The first guess for a line, from its description and the cleaned vendor name. Only names on the chart are returned;
 * when the guess is not on this client's chart, or nothing fits, the result is Uncategorized and not sure.
 */
export function guessCategory(line: { description: string; vendor: string; direction: Direction }, chart: string[]): CategoryGuess {
  const { description, vendor, direction } = line;
  const text = `${description} ${vendor}`.toUpperCase();
  for (const rule of RULES) {
    if (rule.direction && rule.direction !== direction) continue;
    if (!rule.test.test(text)) continue;
    const name = onChart(chart, rule.category);
    if (name) return { category: name, sure: rule.sure };
  }
  if (direction === 'in') {
    const sales = onChart(chart, 'Sales / income');
    if (sales) return { category: sales, sure: false };
  }
  return { category: onChart(chart, UNCATEGORIZED) ?? UNCATEGORIZED, sure: false };
}
