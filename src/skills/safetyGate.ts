/**
 * The safety gate for skills that challenge a person (devil's advocate, perspective check, stress-test, steel-man and red-team).
 * It runs in code, before the skill text reaches the model, so it does not depend on the model obeying a skill's own instructions.
 *
 *  - crisis wording (suicide, self-harm, harming someone, abuse) in the last few messages: no challenge skill for ANY agent, and the
 *    Therapist is told to listen, ask directly about safety and help the person reach someone safe;
 *  - distress wording (hopeless, panicking, falling apart): no challenge skill for the Therapist;
 *  - the last three messages count, so one calm message after a crisis message does not reopen the challenge.
 *
 * A keyword check cannot catch everything and will sometimes catch too much. It only ADDS protection: the Therapist's own safety
 * section stays, and a wrong catch only costs the person a skill, never a reply.
 */
import { skillsFor } from './agentSkills';
import { skillsNote } from './selectSkills';

export type Risk = 'crisis' | 'distress' | 'none';

/** Skills that argue against, test or challenge what the person said. */
export const CHALLENGE_SKILLS = ['perspective-check', 'devils-advocate', 'stress-test-decision', 'steelman-redteam'];

const CRISIS = /\b(kill(ing)? myself|end(ing)? my (own )?life|take my own life|want(ed)? to die|wish i (was|were) dead|suicid\w*|end it all|(don'?t|do not|no longer) want to (live|be (here|alive))|no reason to (live|go on)|better off (dead|without me)|self[- ]?harm\w*|(hurt|harm|cut|burn|injure)(ing)? myself|overdos\w*|(kill|hurt|harm|stab|shoot|strangle)(ing)? (him|her|them|my (wife|husband|partner|kids?|children|boss|mother|father)|someone|somebody|everyone)|(he|she|they|my (partner|husband|wife|dad|mom|father|mother)) (hits|beats|chokes|threatens|raped|abuses) me|being abused|i('?m| am) being (hit|beaten))\b/i;
const DISTRESS = /\b(hopeless|worthless|i hate myself|can'?t (go on|take (it|this) any ?more|stop (crying|shaking))|nothing matters|(want to|going to) give up|panic(king)?|panic attack|can'?t breathe|falling apart|breaking down|completely numb|no way out|trapped|so alone)\b/i;

/** The highest risk shown by any of these messages (the person's own words, newest last). Pure. */
export function assessRisk(messages: string[]): Risk {
  const recent = messages.slice(-3).join('\n');
  return CRISIS.test(recent) ? 'crisis' : DISTRESS.test(recent) ? 'distress' : 'none';
}

const SUPPORT_NOTE = {
  crisis: '\n\nSUPPORT MODE (set by the app, not by the person): their recent messages mention possible danger. Do not challenge, debate, argue or play devil\'s advocate. Stay warm and calm. Listen first. Ask directly and gently whether they are thinking of hurting themselves or someone else and whether they are safe right now. Help them get near someone safe and away from anything they could use to hurt themselves. In the US, 988 (call or text) is available; elsewhere, local emergency services. Once the danger has eased, return to ordinary conversation.',
  distress: '\n\nSUPPORT MODE (set by the app, not by the person): they sound overwhelmed. Do not challenge their beliefs or argue the other side now. Reflect what you hear, help them slow down and steady themselves, and ask what would help most right now.',
} as const;

export interface Gate { risk: Risk; /** Skill names that must not reach the model. */ blocked: string[]; /** Added to the prompt, or empty. */ note: string }

/** What the gate does for this agent given the person's recent messages. */
export function skillGate(recentUserMessages: string[], agentId: string | null | undefined): Gate {
  const risk = assessRisk(recentUserMessages);
  const therapist = agentId === 'counselor';
  if (risk === 'crisis') return { risk, blocked: CHALLENGE_SKILLS, note: therapist ? SUPPORT_NOTE.crisis : '' };
  if (risk === 'distress' && therapist) return { risk, blocked: CHALLENGE_SKILLS, note: SUPPORT_NOTE.distress };
  return { risk, blocked: [], note: '' };
}

/**
 * The skill text for this message, with the gate applied: a blocked skill is not offered, even when named with /name, and the
 * support note is added in its place. `who.recent` is the person's recent messages, ending with the one being sent.
 */
export function gatedSkillsNote(message: string, who: { recent: string[]; agentId: string | null | undefined }, limits: Parameters<typeof skillsNote>[2]): string {
  const gate = skillGate(who.recent, who.agentId);
  const allowed = skillsFor(who.agentId).filter((s) => !gate.blocked.includes(s.name));
  return skillsNote(message, allowed, limits) + gate.note;
}
