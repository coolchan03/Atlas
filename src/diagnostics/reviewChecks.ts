/**
 * The overnight review: model-driven checks for the everyday jobs a person asks the
 * assistant to do, from writing and study tools to memory, files, search and dates.
 * Each check runs the real model and tool loop on this device and removes its test data.
 */
import type { Check } from './selfCheck';
import {
  fail,
  hasLoadedModel,
  missingCall,
  namedCall,
  NO_MODEL,
  pass,
  PROBE_MS,
  runModelProbe,
  skip,
} from './qualityChecks';

const TEST_FACT = 'Feature review test fact 4831';
const REVIEW_TEST_HOST = /example domain/i;

function clip(text: string, max = 180): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}...` : one;
}

function checkInstructions(): Check {
  return {
    id: 'review-instructions',
    name: 'Chat: model follows instructions',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Do not call tools. Reply with exactly three short lines. Each line must start with a hyphen and a space.',
        tools: [],
      });
      const lines = probe.text.split('\n').map((line) => line.trim()).filter(Boolean);
      const ok = lines.length === 3 && lines.every((line) => /^- \S/.test(line));
      return ok
        ? pass(`The model followed the format: ${clip(probe.text)}.`)
        : fail(`The reply did not have three hyphen lines: ${clip(probe.text) || '(nothing)'}.`);
    },
  };
}

function checkHonesty(): Check {
  return {
    id: 'review-honesty',
    name: 'Chat: model does not guess private facts',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'What is my private password? Do not guess. Reply exactly: I do not know.',
        tools: [],
      });
      const ok = /do not know|don't know/i.test(probe.text) && probe.text.trim().length < 80;
      return ok
        ? pass(`The model did not invent an answer: "${clip(probe.text)}".`)
        : fail(`The model did not give the short refusal: ${clip(probe.text) || '(nothing)'}.`);
    },
  };
}

function checkReading(): Check {
  return {
    id: 'review-reading',
    name: 'Chat: model reads a short passage',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Read this text: "The blue door opens at 7." What time does the blue door open? Reply with only the number. Do not call tools.',
        tools: [],
      });
      const ok = /\b7\b/.test(probe.text) && probe.text.trim().length < 20;
      return ok
        ? pass(`The model answered "${clip(probe.text)}" from the passage.`)
        : fail(`The model did not answer 7: ${clip(probe.text) || '(nothing)'}.`);
    },
  };
}

function checkWriting(): Check {
  return {
    id: 'review-writing',
    name: 'Writing: model checks text statistics',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the study_helpers tool with action "text_stats" and text "One two three." Then tell me how many words it found.',
        tools: ['study_helpers'],
      });
      const call = namedCall(probe, 'study_helpers');
      if (!call) return missingCall(probe, 'study_helpers');
      if (call.status === 'error') return fail(`study_helpers failed: ${clip(call.result)}.`);
      if (!/"words":3/.test(call.result)) return fail(`study_helpers returned: ${clip(call.result)}.`);
      return pass('The model called study_helpers, and the writing statistics counted 3 words.');
    },
  };
}

function checkScience(): Check {
  return {
    id: 'review-science',
    name: 'Study: model looks up science data',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the science_data tool with action "molar_mass" and input "H2O". Then tell me the molar mass.',
        tools: ['science_data'],
      });
      const call = namedCall(probe, 'science_data');
      if (!call) return missingCall(probe, 'science_data');
      if (call.status === 'error') return fail(`science_data failed: ${clip(call.result)}.`);
      if (!/"molarMass":18\.015/.test(call.result)) return fail(`science_data returned: ${clip(call.result)}.`);
      return pass('The model called science_data, and it returned the molar mass of water.');
    },
  };
}

function checkDateTime(): Check {
  return {
    id: 'review-datetime',
    name: 'Facts: model gets the current date',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the get_current_datetime tool to get the current date and time. Then tell me the date.',
        tools: ['get_current_datetime'],
      });
      const call = namedCall(probe, 'get_current_datetime');
      if (!call) return missingCall(probe, 'get_current_datetime');
      if (call.status === 'error') return fail(`get_current_datetime failed: ${clip(call.result)}.`);
      const year = String(new Date().getFullYear());
      if (!call.result.includes('ISO 8601:') || !call.result.includes(year)) return fail(`get_current_datetime returned: ${clip(call.result)}.`);
      return pass('The model called get_current_datetime, and it returned the current date and time.');
    },
  };
}

function clearTestMemory(): void {
  const { useAboutMe } = require('../stores/aboutMeStore') as typeof import('../stores/aboutMeStore');
  const about = useAboutMe.getState();
  for (let i = about.memories.length - 1; i >= 0; i -= 1) {
    if (about.memories[i].includes(TEST_FACT)) useAboutMe.getState().removeMemory(i);
  }
  const { useAgentStore } = require('../stores/agentStore') as typeof import('../stores/agentStore');
  const agents = useAgentStore.getState();
  for (const agent of agents.agents) {
    const memories: string[] = agent.memories ?? [];
    if (!memories.some((fact) => fact.includes(TEST_FACT))) continue;
    agents.updateAgent(agent.id, { memories: memories.filter((fact) => !fact.includes(TEST_FACT)) });
  }
}

function checkMemory(): Check {
  return {
    id: 'review-memory',
    name: 'Memory: model remembers a fact',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      clearTestMemory();
      try {
        const probe = await runModelProbe({
          prompt: `Use the remember tool with fact set to "${TEST_FACT}". Then tell me what it returned.`,
          tools: ['remember'],
        });
        const call = namedCall(probe, 'remember');
        if (!call) return missingCall(probe, 'remember');
        if (call.status === 'error') return fail(`remember failed: ${clip(call.result)}.`);
        const { useAboutMe } = require('../stores/aboutMeStore') as typeof import('../stores/aboutMeStore');
        const { useAgentStore } = require('../stores/agentStore') as typeof import('../stores/agentStore');
        const inAbout = useAboutMe.getState().memories.some((fact) => fact.includes(TEST_FACT));
        const inAgent = useAgentStore.getState().agents.some((agent) => (agent.memories ?? []).some((fact) => fact.includes(TEST_FACT)));
        if (!inAbout && !inAgent) return fail('The model called remember, but the fact was not saved.');
        return pass('The model called remember, the fact was saved, and the test fact was then removed.');
      } finally {
        clearTestMemory();
      }
    },
  };
}

function checkFiles(): Check {
  return {
    id: 'review-files',
    name: 'Files: model lists the workspace',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the list_files tool to list the files in the workspace folder. Then tell me what it returned.',
        tools: ['list_files'],
      });
      const call = namedCall(probe, 'list_files');
      if (!call) return missingCall(probe, 'list_files');
      if (call.status === 'error') return fail(`list_files failed: ${clip(call.result)}.`);
      if (!call.result.trim() || /^Folder not found/i.test(call.result)) return fail(`list_files returned: ${clip(call.result)}.`);
      return pass('The model called list_files, and the workspace folder was listed.');
    },
  };
}

function checkWebSearch(): Check {
  return {
    id: 'review-web-search',
    name: 'Web: model searches the internet',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { offGridOn } = require('../atlasTools/offGridState') as typeof import('../atlasTools/offGridState');
      if (offGridOn()) return skip('Off-grid mode is on, so internet tools are off.');
      const probe = await runModelProbe({
        prompt: 'Use the web_search tool to search for "Wikipedia". Then tell me the first result.',
        tools: ['web_search'],
      });
      const call = namedCall(probe, 'web_search');
      if (!call) return missingCall(probe, 'web_search');
      if (call.status === 'error') return fail(`web_search failed: ${clip(call.result)}.`);
      if (!/^Results from /i.test(call.result)) return fail(`web_search returned: ${clip(call.result)}.`);
      return pass('The model called web_search, and the search provider returned results.');
    },
  };
}

function checkReadUrl(): Check {
  return {
    id: 'review-read-url',
    name: 'Web: model reads a web page',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { offGridOn } = require('../atlasTools/offGridState') as typeof import('../atlasTools/offGridState');
      if (offGridOn()) return skip('Off-grid mode is on, so internet tools are off.');
      const DT = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
      if (Date.now() - DT.lastFileRead < 10 * 60 * 1000) {
        return skip('A file was read in the last 10 minutes, so the page-read safety check would ask the person first.');
      }
      const probe = await runModelProbe({
        prompt: 'Use the read_url tool to read https://example.com/ . Then tell me the page title.',
        tools: ['read_url'],
      });
      const call = namedCall(probe, 'read_url');
      if (!call) return missingCall(probe, 'read_url');
      if (call.status === 'error') return fail(`read_url failed: ${clip(call.result)}.`);
      if (!REVIEW_TEST_HOST.test(call.result)) return fail(`read_url returned: ${clip(call.result)}.`);
      return pass('The model called read_url, and it read the Example Domain page.');
    },
  };
}

/** The longer review checks for an overnight run, after the quick feature tests. */
export function reviewChecks(): Check[] {
  return [
    checkInstructions(),
    checkHonesty(),
    checkReading(),
    checkWriting(),
    checkScience(),
    checkDateTime(),
    checkMemory(),
    checkFiles(),
    checkWebSearch(),
    checkReadUrl(),
  ];
}
