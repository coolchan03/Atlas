import { useTripStore, type SavedTrip } from './tripStore';
import { planTrip, type TripPlan } from './tripPlanner';

/** The active trip and its plan when that trip is for this course's language; null otherwise. */
export function useActiveTrip(code: string): { trip: SavedTrip; plan: TripPlan } | null {
  const trip = useTripStore((s) => s.trips.find((t) => t.id === s.activeId));
  if (!trip) return null;
  const result = planTrip(trip);
  return result.ok && result.plan.language === code ? { trip, plan: result.plan } : null;
}
