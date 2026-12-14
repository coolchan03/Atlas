/**
 * Guesses who a bank line was paid to or received from, from the bank's description:
 * "SQ *JOES COFFEE 4421 PORTLAND OR" -> "Joe's Coffee", "AMZN Mktp US*2K4" -> "Amazon",
 * "ZELLE PAYMENT FROM JANE DOE CONF# 1234" -> "Jane Doe", "ACME INC DES:PAYROLL ID:..." -> "Acme Inc".
 * It also gives a stable key (the cleaned name in capitals) so a person's correction for one line applies to every
 * line from the same place. The result is always a guess; only the person's own correction is not. Pure.
 */
export interface VendorGuess { name: string; key: string }

/** Known names that banks shorten or decorate. Checked against the description in capitals. */
const KNOWN: Array<[RegExp, string]> = [
  [/\bAMZN\b|\bAMAZON(\.COM|\s+MKTP|\s+MARKETPLACE)?\b/, 'Amazon'],
  [/\bAMAZON\s+PRIME\b|\bPRIME\s+VIDEO\b/, 'Amazon Prime'],
  [/\bWM\s+SUPERCENTER\b|\bWAL-?MART\b|\bWALMART\b/, 'Walmart'],
  [/\bCOSTCO\b/, 'Costco'],
  [/\bTARGET\b/, 'Target'],
  [/\bHOME\s?DEPOT\b|\bTHE HOME DEPOT\b/, 'The Home Depot'],
  [/\bLOWE'?S\b/, "Lowe's"],
  [/\bSTAPLES\b/, 'Staples'],
  [/\bOFFICE\s?DEPOT\b|\bOFFICEMAX\b/, 'Office Depot'],
  [/\bSHELL\b/, 'Shell'],
  [/\bEXXON\s?MOBIL\b|\bEXXON\b/, 'ExxonMobil'],
  [/\bMOBIL\b/, 'Mobil'],
  [/\bCHEVRON\b/, 'Chevron'],
  [/\bCIRCLE\s?K\b/, 'Circle K'],
  [/\bSUNOCO\b/, 'Sunoco'],
  [/\bVALERO\b/, 'Valero'],
  [/\bMARATHON\s+PETRO|\bMARATHON\b/, 'Marathon'],
  [/\bSPEEDWAY\b/, 'Speedway'],
  [/\bQUIKTRIP\b|\bQT\s+\d/, 'QuikTrip'],
  [/\bWAWA\b/, 'Wawa'],
  [/\bSHEETZ\b/, 'Sheetz'],
  [/\bCASEYS?\b/, "Casey's"],
  [/\bLOVE'?S\s+(TRAVEL|COUNTRY)/, "Love's"],
  [/\bBP#|\bBP\s+\d|\bBP\s+PRODUCTS\b/, 'BP'],
  [/\bSTARBUCKS\b/, 'Starbucks'],
  [/\bMCDONALD'?S\b/, "McDonald's"],
  [/\bCHICK-?FIL-?A\b/, 'Chick-fil-A'],
  [/\bDOORDASH\b|\bDD\s?\*DOORDASH/, 'DoorDash'],
  [/\bUBER\s*\*?\s*EATS\b/, 'Uber Eats'],
  [/\bUBER\b/, 'Uber'],
  [/\bLYFT\b/, 'Lyft'],
  [/\bGRUBHUB\b/, 'Grubhub'],
  [/\bNETFLIX\b/, 'Netflix'],
  [/\bSPOTIFY\b/, 'Spotify'],
  [/\bGOOGLE\s*\*?\s*(GSUITE|WORKSPACE|G\s?SUITE)/, 'Google Workspace'],
  [/\bGOOGLE\s*\*?\s*ADS\b/, 'Google Ads'],
  [/\bGOOGLE\b/, 'Google'],
  [/\bMSFT\b|\bMICROSOFT\b/, 'Microsoft'],
  [/\bADOBE\b/, 'Adobe'],
  [/\bINTUIT\b|\bQUICKBOOKS\b|\bQBOOKS\b/, 'Intuit QuickBooks'],
  [/\bAPPLE\.COM\/BILL\b|\bAPPLE\.COM\b/, 'Apple'],
  [/\bZOOM\.US\b|\bZOOM\s+VIDEO\b/, 'Zoom'],
  [/\bDROPBOX\b/, 'Dropbox'],
  [/\bCANVA\b/, 'Canva'],
  [/\bGODADDY\b/, 'GoDaddy'],
  [/\bSQUARESPACE\b/, 'Squarespace'],
  [/\bSHOPIFY\b/, 'Shopify'],
  [/\bFACEBK\b|\bMETA\s+(ADS|PLATFORMS)\b|\bFACEBOOK\b/, 'Meta (Facebook)'],
  [/\bVERIZON\b|\bVZWRLSS\b/, 'Verizon'],
  [/\bAT&T\b|\bATT\*/, 'AT&T'],
  [/\bT-?MOBILE\b/, 'T-Mobile'],
  [/\bCOMCAST\b|\bXFINITY\b/, 'Xfinity'],
  [/\bSPECTRUM\b|\bCHARTER\s+COMM/, 'Spectrum'],
  [/\bUSPS\b/, 'USPS'],
  [/\bUPS\b/, 'UPS'],
  [/\bFEDEX\b/, 'FedEx'],
  [/\bSTAMPS\.COM\b/, 'Stamps.com'],
  [/\bGEICO\b/, 'GEICO'],
  [/\bSTATE\s+FARM\b/, 'State Farm'],
  [/\bPROGRESSIVE\b/, 'Progressive'],
  [/\bALLSTATE\b/, 'Allstate'],
  [/\bGUSTO\b/, 'Gusto'],
  [/\bADP\b/, 'ADP'],
  [/\bPAYCHEX\b/, 'Paychex'],
  [/\bIRS\b|\bUSATAXPYMT\b|\bEFTPS\b/, 'IRS'],
  [/\bAUTOZONE\b/, 'AutoZone'],
  [/\bO'?REILLY\s+AUTO/, "O'Reilly Auto Parts"],
  [/\bJIFFY\s+LUBE\b/, 'Jiffy Lube'],
  [/\bSTRIPE\b/, 'Stripe'],
  [/\bSQUARE\s+INC\b|\bSQ\s+\*?\s*(DEP|DEPOSIT|TRANSFER)\b/, 'Square'],
  [/\bPAYPAL\s+(TRANSFER|INST\s+XFER)\b/, 'PayPal'],
  [/\bAIRBNB\b/, 'Airbnb'],
  [/\bDELTA\s+AIR\b/, 'Delta Air Lines'],
  [/\bUNITED\s+AIR/, 'United Airlines'],
  [/\bSOUTHWEST\s+AIR|\bSOUTHWES\b/, 'Southwest Airlines'],
  [/\bAMERICAN\s+AIR/, 'American Airlines'],
  [/\bMARRIOTT\b/, 'Marriott'],
  [/\bHILTON\b/, 'Hilton'],
];

/** Lead-in words banks add before the name. Removed from the start, in any order. */
const LEAD = [
  /^(POS|DBT|DEBIT|CHECKCARD|CHECK\s?CARD|VISA|MC|CARD)\s+(PURCHASE|PURCH|PUR|DEBIT|DDA\s+PUR)?\s*(WITH\s+PIN)?\s*/,
  /^(DEBIT\s+CARD|CARD)\s+PURCHASE\s*(-|WITH\s+PIN)?\s*/,
  /^(RECURRING\s+)?(PAYMENT|PURCHASE)\s+AUTHORI[ZS]ED\s+ON\s+\d{1,2}\/\d{1,2}\s*/,
  /^PURCHASE\s+(RETURN\s+)?/,
  /^CHECKCARD\s+\d{4}\s*/,
  /^(ACH|ELECTRONIC|ONLINE|E-?CHECK)\s+(DEBIT|CREDIT|PAYMENT|PMT|DEPOSIT|WITHDRAWAL|ACH)?\s*/,
  /^(PREAUTHORIZED|PRE-AUTH)\s+(DEBIT|CREDIT)\s*/,
  /^(BILL\s?PAY(MENT)?|BILLPAY)\s+(TO\s+)?/,
  /^\d{1,2}\/\d{1,2}\s+/,
  /^(SQ|SQU|TST|SP|PP|PY|CLV|IC|IN|BT|DD|GOOGLE|PAYPAL)\s?\*\s*/,
  /^SP\+\s*/,
];

/** Business words after which a first word ending in S is read as a name with an apostrophe: "JOES COFFEE" -> "Joe's Coffee". */
const PLACE_WORDS = /^(COFFEE|CAFE|PIZZA|PIZZERIA|BAR|GRILL|DINER|DELI|BAKERY|AUTO|GARAGE|TIRE|TIRES|PLACE|KITCHEN|TACOS|BURGERS|BBQ|BARBER|SALON|SHOP|STORE|MARKET|HARDWARE|BAGELS|DONUTS|STEAKHOUSE|PUB|TAVERN|RESTAURANT|CAR|PLUMBING|ELECTRIC|LANDSCAPING|CLEANING)$/;
const SMALL_WORDS = new Set(['and', 'of', 'the', 'for', 'in', 'at', 'on', 'to']);
const KEEP_CAPS = new Set(['LLC', 'INC', 'LLP', 'PC', 'PLLC', 'CO', 'USA', 'US', 'IRS', 'ATM', 'DMV', 'BBQ', 'UPS', 'USPS', 'CPA']);
const STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';

function titleCase(words: string[]): string {
  return words.map((w, i) => {
    if (KEEP_CAPS.has(w)) return w === 'CO' ? 'Co' : w === 'INC' ? 'Inc' : w;
    const lower = w.toLowerCase();
    if (i > 0 && SMALL_WORDS.has(lower)) return lower;
    return lower.replace(/(^|[-/.&])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  }).join(' ');
}

/** The name part of a person-to-person payment: "ZELLE PAYMENT TO JANE DOE CONF# ..." -> "JANE DOE". */
function personPayment(text: string): { service: string; who?: string } | null {
  const zelle = text.match(/\bZELLE\b(?:\s+PAYMENT)?(?:\s+(?:TO|FROM))?\s+([A-Z][A-Z .'-]{1,40}?)(?=\s+(?:CONF|REF|ON\s+\d|ID|JPM|BAC|WFCT|\d)|$)/);
  if (zelle) return { service: 'Zelle', who: zelle[1].trim() };
  if (/\bZELLE\b/.test(text)) return { service: 'Zelle' };
  const venmo = text.match(/\bVENMO\b\s*\*?\s*(?:PAYMENT|CASHOUT)?\s*([A-Z][A-Z .'-]{1,40}?)?(?=\s+\d|\s+ID|$)/);
  if (venmo) return { service: 'Venmo', who: venmo[1]?.trim() && !/^(PAYMENT|CASHOUT|INC)$/.test(venmo[1].trim()) ? venmo[1].trim() : undefined };
  const cashApp = text.match(/\b(CASH\s?APP|SQC\*)\s*\*?\s*([A-Z][A-Z .'-]{1,40}?)?(?=\s+\d|$)/);
  if (cashApp) return { service: 'Cash App', who: cashApp[2]?.trim() || undefined };
  return null;
}

/** The company name an ACH line carries: "ORIG CO NAME:ACME INC" or "ACME INC DES:PAYROLL ID:...". */
function achName(text: string): string | null {
  const orig = text.match(/ORIG(?:INATOR)?\s+CO\s+NAME\s*:\s*([A-Z0-9 &.,'-]+?)(?=\s+(?:CO\s+ENTRY|ORIG\s+ID|ENTRY\s+DESCR|DESC\s+DATE|CO\s+ID|SEC:|IND\s+ID|IND\s+NAME)|$)/);
  if (orig) return orig[1].trim();
  const des = text.match(/^([A-Z0-9 &.,'-]+?)\s+DES:/);
  if (des) return des[1].trim();
  return null;
}

const named = (name: string): VendorGuess => ({ name, key: name.toUpperCase() });

/** Lines whose payee is the bank itself or the person's own money: known brands, person-to-person apps, ATM, transfers, fees, interest, checks. */
function specialLine(upper: string): VendorGuess | null {
  const known = KNOWN.find(([pattern]) => pattern.test(upper));
  if (known) return named(known[1]);
  const person = personPayment(upper);
  if (person) return named(person.who ? titleCase(person.who.split(' ').filter(Boolean)) : person.service);
  if (/\bATM\b/.test(upper) && /\b(WITHDRAW|WDL|CASH)/.test(upper)) return { name: 'ATM cash withdrawal', key: 'ATM CASH' };
  if (/\b(TRANSFER|XFER)\b/.test(upper) && /\b(TO|FROM)\b/.test(upper) && /\b(CHK|CHECKING|SAV|SAVINGS|ACCT|ACCOUNT|X{2,}\d{4}|\*\d{4})\b/.test(upper)) {
    const last4 = upper.match(/(?:X{2,}|\*|\.\.\.)(\d{4})\b/)?.[1] ?? upper.match(/\b(\d{4})\b/)?.[1];
    return named(`Transfer ${/\bFROM\b/.test(upper) ? 'from' : 'to'} account${last4 ? ` ending ${last4}` : ''}`);
  }
  if (/\b(SERVICE|MAINTENANCE|MONTHLY|OVERDRAFT|NSF|WIRE|ATM)\s+(FEE|CHARGE|CHG)\b/.test(upper)) return { name: 'Bank fee', key: 'BANK FEE' };
  if (/\bINTEREST\s+(PAID|EARNED|PAYMENT|CREDIT)\b/.test(upper)) return { name: 'Bank interest', key: 'BANK INTEREST' };
  const check = upper.match(/^CHECK\s*#?\s*(\d+)/);
  if (check) return { name: `Check ${check[1]}`, key: `CHECK ${check[1]}` };
  return null;
}

/** The description with the bank's lead-ins, card numbers, references, dates, phone numbers and the card purchase's city and state taken off. */
function stripNoise(text: string, isAch: boolean): string {
  let out = text;
  for (let pass = 0; pass < 3; pass++) for (const lead of LEAD) out = out.replace(lead, '');
  return out
    .replace(/\b(X{2,}|\*{2,})\d{2,4}\b/g, ' ')
    .replace(/\bCARD\s*#?\s*\d{4}\b/g, ' ')
    .replace(/\b(CONF|REF|ID|TRACE|TRN|SEQ|AUTH)\s*[#:]?\s*\w+/g, ' ')
    .replace(/\bWWW\.|\.COM\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    .replace(/\(?\d{3}\)?[ -]?\d{3}-\d{4}\b/g, ' ')
    .replace(/#\s*\d+/g, ' ')
    .replace(/\*[\w-]*/g, ' ')
    // A card purchase ends in the city and state; a company name from an ACH line does not ("INSURANCE CO" is not Colorado).
    .replace(isAch ? /$^/ : new RegExp(`\\s+(?:[A-Z]+\\s+){0,1}(${STATES})\\s*$`), ' ')
    .replace(/\b\d{3,}\b/g, ' ')
    .replace(/[^A-Z0-9&' .-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The cleaned name and its key. Never empty: when nothing is left the whole description, tidied, is the name. */
export function guessVendor(description: string): VendorGuess {
  const upper = description.toUpperCase().replace(/\s+/g, ' ').trim();
  const special = specialLine(upper);
  if (special) return special;
  const ach = achName(upper);
  const words = stripNoise(ach ?? upper, ach !== null).split(' ').filter((w) => w && !/^[-.]+$/.test(w)).slice(0, 5);
  if (!words.length) return { name: titleCase(upper.split(' ').slice(0, 4)), key: upper.slice(0, 40) };
  if (words.length >= 2 && words[0].length >= 4 && words[0].endsWith('S') && !words[0].endsWith('SS') && PLACE_WORDS.test(words[1])) {
    words[0] = `${words[0].slice(0, -1)}'S`;
  }
  return named(titleCase(words));
}
