/**
 * The questions the job assistant asks next, based on what the person has already said. Pure: the job chat
 * asks the first one returned, and the answer is saved to the job preferences before asking again.
 */
import { WORK_STYLE_TRAITS, type JobPreferences } from './jobPreferences';

export interface IntakeQuestion {
  /** Which preference this question fills, so the chat knows where the answer goes. */
  field: 'roles' | 'minimumPay' | 'places' | 'locations' | 'workStyle' | 'avoid';
  text: string;
}

/** Asked in this order, after the basics are filled. A follow-up is added only when the answer makes it relevant. */
export function nextIntakeQuestions(p: JobPreferences, avoid: string): IntakeQuestion[] {
  const out: IntakeQuestion[] = [];
  if (p.roles.trim() === '') out.push({ field: 'roles', text: 'What kind of work are you looking for? Give me one or two job titles, even rough ones.' });
  if (p.places.length === 0) out.push({ field: 'places', text: 'Would you rather work remote, hybrid, or on site? You can pick more than one.' });
  const inPerson = p.places.includes('onsite') || p.places.includes('hybrid');
  if (inPerson && p.locations.trim() === '') out.push({ field: 'locations', text: 'Which towns or cities can you reach for in-person work, and how far will you travel?' });
  if (p.minimumPay.trim() === '') out.push({ field: 'minimumPay', text: 'What is the lowest yearly pay you would accept? Leave it blank if you would rather not say.' });
  const missing = WORK_STYLE_TRAITS.filter((t) => !p.workStyle[t.key]);
  if (missing.length > 0) out.push({ field: 'workStyle', text: `How do you like to work? Start with: ${missing[0].label.toLowerCase()}.` });
  if (avoid.trim() === '') out.push({ field: 'avoid', text: 'Is there anything you would never take? For example a type of company, shift, or industry.' });
  return out;
}
