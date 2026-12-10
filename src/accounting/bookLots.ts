import { add, display, isZero, negate, ratio, rational, sign, zero, type Rational } from './rational';

/**
 * Investment lots and cost basis. A purchase opens a lot with exact units and cost. A sale closes lots in FIFO
 * order, or in the named order when lot ids are given, and realizes gain = proceeds - basis for each slice.
 * Units, basis and proceeds are exact rationals. Nothing is rounded: a slice whose value does not terminate is
 * shown as a fraction.
 */
export interface Lot { id: string; acquired: string; units: string; cost: string }
export interface Disposal { date: string; units: string; proceeds: string; lotIds?: string[] }
export interface Realized { lotId: string; units: string; basis: string; proceeds: string; gain: string }
export interface PricePoint { date: string; price: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^-?\d{1,15}(\.\d{1,9})?$/;
const FRACTION = /^-?\d{1,19}\/\d{1,19}$/;

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Exact decimal ("12.50") or a stored rational ("25/2"). Anything else is refused, never parsed as a float. */
export function exactValue(text: string): Rational {
  if (FRACTION.test(text)) return rational(text);
  assert(DECIMAL.test(text), 'Enter an exact decimal amount.');
  const negative = text.startsWith('-');
  const [whole, frac = ''] = text.replace('-', '').split('.');
  const digits = BigInt(whole + frac);
  return ratio(negative ? -digits : digits, BigInt(10) ** BigInt(frac.length));
}

const mul = (a: Rational, b: Rational): Rational => ratio(a.n * b.n, a.d * b.d);
const div = (a: Rational, b: Rational): Rational => ratio(a.n * b.d, a.d * b.n);
const positive = (r: Rational) => sign(r) > 0;
const byAcquisition = (a: Lot, b: Lot) => (a.acquired < b.acquired ? -1 : a.acquired > b.acquired ? 1 : a.id.localeCompare(b.id));

/** Add a lot. Identifiers are unique within the book; units must be positive, cost non-negative. */
export function openLot(lots: Lot[], lot: Lot): Lot[] {
  assert(lot.id.trim().length > 0 && !lots.some(l => l.id === lot.id), 'Each lot needs a new identifier.');
  assert(DATE.test(lot.acquired), 'Each lot needs an acquisition date (YYYY-MM-DD).');
  assert(positive(exactValue(lot.units)), 'A lot needs positive units.');
  assert(sign(exactValue(lot.cost)) >= 0, 'A lot cost cannot be negative.');
  return [...lots, lot];
}

function selectLots(lots: Lot[], lotIds: string[] | undefined): Lot[] {
  if (!lotIds?.length) return [...lots].sort(byAcquisition);
  return lotIds.map(id => {
    const lot = lots.find(l => l.id === id);
    assert(lot, 'A named lot does not exist.');
    return lot;
  });
}

/**
 * Close units against lots. Each slice's basis is the lot's remaining cost scaled by the share of its units sold.
 * Proceeds are apportioned to each slice by units, exactly. Lots are returned in their original order.
 */
export function disposeUnits(lots: Lot[], sale: Disposal): { lots: Lot[]; realized: Realized[]; basis: string; gain: string } {
  assert(DATE.test(sale.date), 'Sales need a date (YYYY-MM-DD).');
  const total = exactValue(sale.units);
  assert(positive(total), 'A sale needs positive units.');
  const proceeds = exactValue(sale.proceeds);
  assert(sign(proceeds) >= 0, 'Proceeds cannot be negative.');
  let remaining = total;
  const closed = new Map<string, Lot>(lots.map(l => [l.id, { ...l }]));
  const realized: Realized[] = [];
  let basisTotal = zero();
  for (const named of selectLots(lots, sale.lotIds)) {
    if (!positive(remaining)) break;
    const lot = closed.get(named.id);
    assert(lot, 'A named lot does not exist.');
    const have = exactValue(lot.units);
    if (!positive(have)) continue;
    const take = sign(add(have, negate(remaining))) >= 0 ? remaining : have;
    const cost = exactValue(lot.cost);
    const basis = mul(div(cost, have), take);
    const slice = mul(div(proceeds, total), take);
    basisTotal = add(basisTotal, basis);
    remaining = add(remaining, negate(take));
    lot.units = display(add(have, negate(take)));
    lot.cost = display(add(cost, negate(basis)));
    realized.push({ lotId: lot.id, units: display(take), basis: display(basis), proceeds: display(slice), gain: display(add(slice, negate(basis))) });
  }
  assert(!positive(remaining), 'The sale is larger than the units held in the selected lots.');
  return {
    lots: lots.map(l => closed.get(l.id) ?? l),
    realized,
    basis: display(basisTotal),
    gain: display(add(proceeds, negate(basisTotal))),
  };
}

/** Latest known price on or before the date. Refuses when nothing is known yet, rather than assuming one. */
export function priceOn(history: PricePoint[], date: string): string {
  assert(DATE.test(date), 'Invalid valuation date.');
  let best: PricePoint | undefined;
  for (const p of history) {
    assert(DATE.test(p.date) && DECIMAL.test(p.price), 'Invalid price history entry.');
    if (p.date <= date && (!best || p.date > best.date)) best = p;
  }
  assert(best, `No price is recorded on or before ${date}.`);
  return best.price;
}

/** Market value of the open units at a price, exact. */
export function marketValue(lot: Lot, price: string): string {
  return display(mul(exactValue(lot.units), exactValue(price)));
}

export const hasNoUnits = (lot: Lot): boolean => isZero(exactValue(lot.units));

export interface Valuation { security: string; units: string; cost: string; price: string; marketValue: string; unrealized: string }

/**
 * Valuation of each security at the latest price on or before the date. A security with no price on or before the
 * date is refused, so a stale or missing quote is never reported as a value.
 */
export function portfolioValue(holdings: Record<string, Lot[]>, prices: Record<string, PricePoint[]>, asOf: string): Valuation[] {
  return Object.keys(holdings).sort().map(security => {
    const open = holdings[security].filter(l => !hasNoUnits(l));
    let units = zero(), cost = zero(), market = zero();
    const price = priceOn(prices[security] ?? [], asOf);
    for (const lot of open) {
      const u = exactValue(lot.units), c = exactValue(lot.cost);
      units = add(units, u); cost = add(cost, c);
      market = add(market, mul(u, exactValue(price)));
    }
    return { security, units: display(units), cost: display(cost), price, marketValue: display(market), unrealized: display(add(market, negate(cost))) };
  });
}
