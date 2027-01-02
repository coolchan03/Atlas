/**
 * "Forget everything about me": one step that wipes what Atlas keeps about the person, on this device. That is the About you
 * fields, every saved fact and its rule, what each helper was asked to remember, the standing instructions, the counselor's notes
 * and the form autofill details. Chats, documents, the journal and files stay: they are the person's own work, not Atlas's notes
 * about them, and each can be deleted on its own screen.
 */
import { EMPTY_ABOUT, useAboutMe } from './aboutMeStore';
import { useAgentStore } from './agentStore';
import { useAppStore } from './appStore';
import { useTherapyStore } from './therapyStore';
import { useAutofillProfile } from '../services/browser/autofillProfile';
import { useAutoMemory } from './autoMemory';

export interface ForgetCounts { facts: number; helperFacts: number; pendingFacts: number; aboutFields: number; instructions: boolean; userName: boolean; counselorNotes: number; autofillFields: number }

/** What a wipe would remove right now, to show in the confirm step. */
export function whatWouldBeForgotten(): ForgetCounts {
  const me = useAboutMe.getState();
  const ai = useAppStore.getState().settings.aiStyle ?? {};
  return {
    facts: me.memories.length,
    helperFacts: useAgentStore.getState().agents.reduce((n, a) => n + (a.memories?.length ?? 0), 0),
    pendingFacts: useAutoMemory.getState().pending.length,
    aboutFields: Object.values(me.about).filter((v) => String(v ?? '').trim()).length,
    instructions: !!String(ai.custom ?? '').trim(),
    userName: !!String(useAppStore.getState().settings.userName ?? '').trim(),
    counselorNotes: useTherapyStore.getState().issues.length,
    autofillFields: Object.values(useAutofillProfile.getState().profile).filter((v) => String(v ?? '').trim()).length,
  };
}

/** The confirm text: what goes, in plain words, and what stays. */
export function forgetSummary(c: ForgetCounts): string {
  const parts = [
    c.facts && `${c.facts} saved ${c.facts === 1 ? 'fact' : 'facts'}`,
    c.helperFacts && `${c.helperFacts} ${c.helperFacts === 1 ? 'fact' : 'facts'} your helpers remember`,
    c.pendingFacts && `${c.pendingFacts} ${c.pendingFacts === 1 ? 'fact' : 'facts'} waiting for your review`,
    c.aboutFields && `${c.aboutFields} About you ${c.aboutFields === 1 ? 'answer' : 'answers'}`,
    c.userName && 'your saved name',
    c.instructions && 'your standing instructions',
    c.counselorNotes && `${c.counselorNotes} counselor ${c.counselorNotes === 1 ? 'note' : 'notes'}`,
    c.autofillFields && `${c.autofillFields} autofill ${c.autofillFields === 1 ? 'detail' : 'details'}`,
  ].filter(Boolean) as string[];
  const what = parts.length ? parts.join(', ') : 'nothing saved about you yet';
  return `This removes ${what} from this device. It cannot be undone. Your chats, documents, journal and files stay.`;
}

/** Wipes everything Atlas keeps about the person on this device, and returns what was there. */
export function forgetEverythingAboutMe(): ForgetCounts {
  const before = whatWouldBeForgotten();
  useAboutMe.setState({ about: { ...EMPTY_ABOUT }, memories: [], memoryRules: {} });
  const agents = useAgentStore.getState();
  for (const a of agents.agents) if (a.memories?.length) agents.updateAgent(a.id, { memories: [] });
  const app = useAppStore.getState();
  const ai = app.settings.aiStyle ?? {};
  const settings: { aiStyle?: typeof ai; userName?: string } = {};
  if (ai.custom) settings.aiStyle = { ...ai, custom: '' };
  if (String(app.settings.userName ?? '').trim()) settings.userName = '';
  if (Object.keys(settings).length) app.updateSettings(settings);
  useAutoMemory.setState({ pending: [] });
  useTherapyStore.setState({ issues: [], lastStartedAt: null });
  const autofill = useAutofillProfile.getState();
  for (const key of Object.keys(autofill.profile) as Array<keyof typeof autofill.profile>) autofill.setField(key, '');
  return before;
}
