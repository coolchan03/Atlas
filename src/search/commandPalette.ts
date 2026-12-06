import { listDestinations, searchEverything, type SearchHit } from './searchIndex';

const EMPTY_DATA = { conversations: [], projects: [], models: [] };
const LIMIT = 16;
const allowed = () => new Set(listDestinations().map(d => d.route));
export function cleanCommandRoutes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const routes = allowed();
  return [...new Set(value.filter((x): x is string => typeof x === 'string' && routes.has(x)))].slice(0, LIMIT);
}
export function toggleCommandRoute(routes: string[], route: string): string[] {
  if (!allowed().has(route)) return cleanCommandRoutes(routes);
  return cleanCommandRoutes(routes.includes(route) ? routes.filter(x => x !== route) : [route, ...routes]);
}
export function recentCommand(routes: string[], route: string): string[] {
  return cleanCommandRoutes([route, ...routes.filter(x => x !== route)]);
}
export function commandHits(query: string, favorites: string[], recent: string[]): SearchHit[] {
  const q = query.replace(/^\s*>\s*/, '').trim();
  if (q.length >= 2) return searchEverything(q, EMPTY_DATA, 40);
  const ids = [...new Set([...cleanCommandRoutes(favorites), ...cleanCommandRoutes(recent), ...listDestinations().map(d => d.route)])];
  const destinations = listDestinations();
  return ids.flatMap(id => {
    const d = destinations.find(x => x.route === id);
    if (!d || (q && !`${d.title} ${d.keywords}`.toLowerCase().includes(q.toLowerCase()))) return [];
    return [{kind:'screen' as const,id:d.route,title:d.title,route:d.route,params:d.params,icon:d.icon,score:0}];
  });
}
