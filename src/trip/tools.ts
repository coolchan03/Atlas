/** The AI's trip tool: turn a list of places into days with times, using the saved planner's rules (the model never decides the route). */
import type { ToolSpec } from '../aitools/types';
import { packingList, planTrip, type Mode } from './trip';

export const TRIP_TOOLS: ToolSpec[] = [
  { name: 'trip_plan', description: 'Plan a trip itinerary offline: give the days, the places (with latitude and longitude when known) and how long to spend at each; get the places in a walking order cut into days with times, what did not fit, and a packing list. Distances are straight-line estimates.', tags: ['trip', 'travel', 'itinerary', 'plan trip', 'vacation', 'holiday', 'packing list', 'route', 'sightseeing', 'days'],
    input: { days: { type: 'integer', description: 'How many days', required: true, min: 1, max: 30 }, places: { type: 'array', description: 'List of {name, minutes?, lat?, lon?}', required: true, items: { type: 'object', properties: { name: { type: 'string', required: true }, minutes: { type: 'number' }, lat: { type: 'number' }, lon: { type: 'number' } } } }, mode: { type: 'string', description: 'walk, transit or car (default walk)', enum: ['walk', 'transit', 'car'] }, month: { type: 'integer', description: 'Month 1-12 for the packing list', min: 1, max: 12 }, activities: { type: 'array', description: 'beach, hiking, ski, business, city, camping', items: { type: 'string' } } },
    output: 'Days with stops and times, places left out, warnings and a packing list.', permissions: ['compute'],
    run: (a) => {
      const places = (a.places as Array<{ name: string; minutes?: number; lat?: number; lon?: number }>).slice(0, 60).map((p, i) => ({ id: `p${i}`, name: String(p.name).slice(0, 60), minutes: Math.min(480, Math.max(10, Number(p.minutes) || 90)), lat: p.lat, lon: p.lon }));
      const days = Number(a.days);
      const it = planTrip({ days, mode: (a.mode ?? 'walk') as Mode, startHour: 9, endHour: 18, places });
      return { days: it.days.map((d) => ({ day: d.day, stops: d.stops.map((s) => `${s.arrive}-${s.leave} ${s.place.name}${s.travelMinutes ? ` (${s.travelMinutes} min to get there)` : ''}`) })), leftOut: it.leftOut.map((p) => p.name), warnings: it.warnings, packing: packingList({ days, month: a.month, activities: a.activities ?? [] }) };
    } },
];
