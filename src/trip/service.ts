/** Asks the loaded model for place ideas and finds their positions in the offline maps when a map covers the destination. */
import { llmService } from '../services/llm';
import { runBackgroundJob } from '../services/llmJobQueue';
import { ensureTextModel } from '../atlasTools/models';
import { findPlaceCoords } from '../atlasMaps/mapQuery';
import { parseSuggestions } from './trip';

export async function suggestPlaces(trip: { where: string; activities: string[]; days: number }): Promise<Array<{ name: string; minutes: number }>> {
  await ensureTextModel(null);
  const { where } = trip;
  const messages = [
    { role: 'system', content: 'You suggest well-known places to visit. Reply with a plain list only.' },
    { role: 'user', content: `Suggest ${Math.min(12, 3 + trip.days * 2)} real, well-known places to visit in ${where}${trip.activities.length ? ` for a trip about ${trip.activities.join(', ')}` : ''}. One per line, as: Name | minutes to spend there. Only places you are sure exist. No other text.` },
  ];
  return parseSuggestions(await runBackgroundJob(() => llmService.generateResponse(messages as never, { disableThinking: true }), { label: 'Suggesting places', maxWaitMs: 5 * 60_000 }));
}

/** A position for each name found in an offline map near the destination (the others are left without one). */
export async function locate(names: string[], near: { lat: number; lon: number } | undefined): Promise<Record<string, { lat: number; lon: number }>> {
  const out: Record<string, { lat: number; lon: number }> = {};
  if (!near) return out;
  for (const n of names) { const hit = await findPlaceCoords(n, near); if (hit) out[n] = { lat: hit.lat, lon: hit.lon }; }
  return out;
}
