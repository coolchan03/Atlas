/** Critical path (CPM and PERT), queuing, order quantity (EOQ) and linear programming. */
import { num, optionalNum, pct, rows, show } from './input';
import { normalCdf } from './mathDist';
import type { Method, Table } from './types';

interface Activity { name: string; time: number; variance: number; after: string[] }

function activities(values: Record<string, string>): Activity[] {
  const list = rows(values, 'activities').map((r, i) => {
    const [name, duration, after = ''] = r;
    if (!name || !duration) throw new Error(`Line ${i + 1}: use name | duration | predecessors.`);
    const parts = duration.split(/[,/]/).map((d) => num(d, `Duration on line ${i + 1}`, { min: 0 }));
    if (parts.length !== 1 && parts.length !== 3) throw new Error(`Line ${i + 1}: give one duration, or optimistic, likely, pessimistic.`);
    const [o, m, p] = parts.length === 3 ? parts : [parts[0], parts[0], parts[0]];
    if (o > m || m > p) throw new Error(`Line ${i + 1}: optimistic must not exceed likely, and likely must not exceed pessimistic.`);
    return { name, time: (o + 4 * m + p) / 6, variance: ((p - o) / 6) ** 2, after: after.split(',').map((a) => a.trim()).filter(Boolean) };
  });
  const names = new Set(list.map((a) => a.name));
  if (names.size !== list.length) throw new Error('Activity names must be different from each other.');
  for (const a of list) for (const b of a.after) if (!names.has(b)) throw new Error(`"${a.name}" waits for "${b}", which is not listed.`);
  return list;
}

/** Predecessors before successors; a loop is an error. */
function ordered(list: Activity[]): Activity[] {
  const done = new Set<string>();
  const out: Activity[] = [];
  while (out.length < list.length) {
    const ready = list.filter((a) => !done.has(a.name) && a.after.every((b) => done.has(b)));
    if (!ready.length) throw new Error(`These activities wait for each other in a loop: ${list.filter((a) => !done.has(a.name)).map((a) => a.name).join(', ')}.`);
    for (const a of ready) { done.add(a.name); out.push(a); }
  }
  return out;
}

export const criticalPath: Method = {
  id: 'cpm', title: 'Critical path (CPM and PERT)', group: 'Operations',
  summary: 'Schedule a project: which steps cannot slip, how much slack the rest have, and the chance of meeting a date.',
  fields: [
    { id: 'activities', label: 'Activities', help: 'One per line: name | duration (or optimistic, likely, pessimistic) | names it waits for', example: 'Gather records | 2,3,4 |\nReconcile | 3,5,13 | Gather records\nPrepare return | 4 | Reconcile\nClient review | 1,2,3 | Reconcile\nFile | 1 | Prepare return, Client review', multiline: true },
    { id: 'deadline', label: 'Deadline (same time units)', help: 'For the chance of meeting it.', example: '16', optional: true },
  ],
  run: (v) => {
    const list = ordered(activities(v));
    const early = new Map<string, { start: number; finish: number }>();
    for (const a of list) {
      const start = Math.max(0, ...a.after.map((b) => early.get(b)!.finish));
      early.set(a.name, { start, finish: start + a.time });
    }
    const length = Math.max(...[...early.values()].map((e) => e.finish));
    const late = new Map<string, { start: number; finish: number }>();
    for (const a of [...list].reverse()) {
      const finish = Math.min(length, ...list.filter((s) => s.after.includes(a.name)).map((s) => late.get(s.name)!.start));
      late.set(a.name, { start: finish - a.time, finish });
    }
    const slack = (a: Activity) => late.get(a.name)!.start - early.get(a.name)!.start;
    const critical = list.filter((a) => Math.abs(slack(a)) < 1e-9);
    // One longest chain, so parallel critical branches do not add their variances together.
    const chain: Activity[] = [];
    let current = critical.find((a) => !a.after.some((b) => critical.some((c) => c.name === b && Math.abs(early.get(b)!.finish - early.get(a.name)!.start) < 1e-9)));
    while (current) {
      chain.push(current);
      const at = early.get(current.name)!.finish;
      const name = current.name;
      current = critical.find((s) => s.after.includes(name) && Math.abs(early.get(s.name)!.start - at) < 1e-9);
    }
    const variance = chain.reduce((s, a) => s + a.variance, 0);
    const deadline = optionalNum(v.deadline, 'Deadline', NaN);
    const chance = Number.isNaN(deadline) ? null : variance > 0 ? normalCdf((deadline - length) / Math.sqrt(variance)) : (deadline >= length ? 1 : 0);
    return {
      headline: `The project takes ${show(length)}. Critical path: ${chain.map((a) => a.name).join(' → ')}.${chance === null ? '' : ` Chance of finishing within ${show(deadline)}: ${pct(chance)}.`}`,
      tables: [{ title: 'Schedule', columns: ['Activity', 'Time', 'Early start', 'Early finish', 'Late start', 'Late finish', 'Slack', 'Critical'],
        rows: list.map((a) => [a.name, show(a.time), show(early.get(a.name)!.start), show(early.get(a.name)!.finish), show(late.get(a.name)!.start), show(late.get(a.name)!.finish), show(slack(a)), Math.abs(slack(a)) < 1e-9 ? 'yes' : '']) }],
      notes: [...(variance > 0 ? [`PERT: standard deviation of the critical path ${show(Math.sqrt(variance))}. The probability assumes the path stays critical and its total is roughly normal.`] : []),
        ...(critical.length > chain.length ? ['More than one path is critical; a delay on any of them delays the project.'] : [])],
    };
  },
};

export const queuing: Method = {
  id: 'queue', title: 'Queuing theory', group: 'Operations',
  summary: 'Waiting lines: how busy the staff are, how long people wait and how long the line gets.',
  fields: [
    { id: 'arrivals', label: 'Arrivals per hour', help: 'Average rate.', example: '10' },
    { id: 'service', label: 'Customers one server can serve per hour', help: 'Average rate.', example: '6' },
    { id: 'servers', label: 'Servers', help: 'How many work side by side.', example: '2' },
    { id: 'spread', label: 'Service time standard deviation (hours)', help: 'One server only. Blank means random (exponential) service.', example: '', optional: true },
  ],
  run: (v) => {
    const lambda = num(v.arrivals, 'Arrivals', { min: 0.000001 });
    const mu = num(v.service, 'Service rate', { min: 0.000001 });
    const s = num(v.servers, 'Servers', { min: 1, max: 200 });
    if (!Number.isInteger(s)) throw new Error('Servers must be a whole number.');
    const rho = lambda / (s * mu);
    if (rho >= 1) throw new Error(`The line grows without end: ${show(lambda)} arrive but only ${show(s * mu)} can be served an hour. Add servers or serve faster.`);
    const a = lambda / mu;
    let term = 1;
    let sum = 0;
    for (let n = 0; n < s; n += 1) { sum += term; term *= a / (n + 1); }
    const tail = term / (1 - rho);
    const p0 = 1 / (sum + tail);
    const wait = tail * p0;
    let lq = (wait * rho) / (1 - rho);
    const notes = ['Assumes random (Poisson) arrivals, first come first served, and nobody leaving the line.'];
    if ((v.spread ?? '').trim()) {
      if (s !== 1) throw new Error('The service spread is only for one server.');
      const sd = num(v.spread, 'Standard deviation', { min: 0 });
      lq = (lambda ** 2 * sd ** 2 + rho ** 2) / (2 * (1 - rho));
      notes.push('Used the Pollaczek-Khinchine formula (M/G/1).');
    }
    const wq = lq / lambda;
    const w = wq + 1 / mu;
    const nextRho = lambda / ((s + 1) * mu);
    return {
      headline: `Staff are busy ${pct(rho)} of the time. The average wait in line is ${show(wq * 60)} minutes.`,
      tables: [{ title: 'Line', columns: ['Measure', 'Value'], rows: [
        ['Utilisation', pct(rho)], ['Chance the system is empty', pct(p0)], ['Chance an arrival must wait', pct(wait)],
        ['Average number in line', show(lq)], ['Average number in the system', show(lambda * w)],
        ['Average wait in line (minutes)', show(wq * 60)], ['Average time in the system (minutes)', show(w * 60)],
        ['Utilisation with one more server', pct(nextRho)],
      ] }],
      notes,
    };
  },
};

export const eoq: Method = {
  id: 'eoq', title: 'Order quantity (EOQ)', group: 'Operations',
  summary: 'How much to order and when, with optional safety stock and quantity discounts.',
  fields: [
    { id: 'demand', label: 'Units needed per year', help: '', example: '1200' },
    { id: 'order', label: 'Cost of placing one order', help: '', example: '50' },
    { id: 'holding', label: 'Holding cost per unit per year', help: 'With discounts, give a percent of the price such as 20%.', example: '6' },
    { id: 'lead', label: 'Lead time (days)', help: '', example: '7', optional: true },
    { id: 'safety', label: 'Daily demand spread and service level (%)', help: 'Standard deviation per day, service level. Example: 2, 95', example: '2, 95', optional: true },
    { id: 'discounts', label: 'Price breaks', help: 'One per line: minimum quantity | unit price', example: '', multiline: true, optional: true },
  ],
  run: (v) => {
    const d = num(v.demand, 'Demand', { min: 0.000001 });
    const k = num(v.order, 'Order cost', { min: 0.000001 });
    const rawHolding = (v.holding ?? '').trim();
    const share = rawHolding.endsWith('%') ? num(rawHolding.slice(0, -1), 'Holding cost percent', { min: 0.000001 }) / 100 : null;
    const holdingAt = (price: number) => (share === null ? num(rawHolding, 'Holding cost', { min: 0.000001 }) : share * price);
    const quantity = (h: number) => Math.sqrt((2 * d * k) / h);
    const tables: Table[] = [];
    let q: number;
    let h: number;
    let purchase: number | null = null;
    if ((v.discounts ?? '').trim()) {
      const breaks = rows(v, 'discounts').map((r, i) => ({ min: num(r[0], `Quantity on price line ${i + 1}`, { min: 0 }), price: num(r[1], `Price on line ${i + 1}`, { min: 0.000001 }) })).sort((a, b) => a.min - b.min);
      const options = breaks.map((b, i) => {
        const bh = holdingAt(b.price);
        const upper = breaks[i + 1]?.min ?? Infinity;
        const best = Math.max(quantity(bh), b.min);
        const feasible = best < upper;
        return { ...b, q: best, h: bh, feasible, total: (d / best) * k + (best / 2) * bh + d * b.price };
      }).filter((o) => o.feasible);
      const best = options.reduce((a, b) => (b.total < a.total ? b : a));
      tables.push({ title: 'Price breaks', columns: ['From quantity', 'Price', 'Best order', 'Yearly total'], rows: options.map((o) => [show(o.min), show(o.price), show(o.q), show(o.total)]) });
      q = best.q; h = best.h; purchase = d * best.price;
    } else {
      if (share !== null) throw new Error('A percent holding cost needs price breaks. Give an amount per unit instead.');
      h = holdingAt(0); q = quantity(h);
    }
    const ordering = (d / q) * k;
    const holding = (q / 2) * h;
    const lead = optionalNum(v.lead, 'Lead time', 0);
    let safety = 0;
    if ((v.safety ?? '').trim()) {
      const [sd, level] = v.safety.split(',');
      const service = num(level, 'Service level', { min: 50, max: 99.999 });
      let low = 0;
      let high = 8;
      for (let i = 0; i < 80; i += 1) { const mid = (low + high) / 2; if (normalCdf(mid) < service / 100) low = mid; else high = mid; }
      safety = low * num(sd, 'Daily spread', { min: 0 }) * Math.sqrt(lead);
    }
    const reorder = (d / 365) * lead + safety;
    tables.unshift({ title: 'Order plan', columns: ['Measure', 'Value'], rows: [
      ['Order quantity', show(q)], ['Orders per year', show(d / q)], ['Days between orders', show(365 / (d / q))],
      ['Reorder when stock reaches', show(reorder)], ['Safety stock', show(safety)],
      ['Yearly ordering cost', show(ordering)], ['Yearly holding cost', show(holding + safety * h)],
      ...(purchase === null ? [] : [['Yearly purchase cost', show(purchase)]]),
    ] });
    return {
      headline: `Order ${show(q)} units at a time, about ${show(d / q)} times a year, when stock reaches ${show(reorder)}.`,
      tables,
      notes: ['Assumes steady demand through a 365-day year and the whole order arriving at once.'],
    };
  },
};
