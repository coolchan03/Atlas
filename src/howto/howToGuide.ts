/**
 * How-to guidance: the steps for pushing and pulling code, updating a repo, building the Atlas APK and Windows app, and publishing
 * a site, written from this repo's own workflows (.github/workflows). One text feeds both the How-to page and the how_to tool, so
 * the agent explains the same steps the page shows.
 */
import type { ToolDefinition } from '../services/tools/types';

export interface HowToTopic { id: string; title: string; steps: string[]; commands?: string }

export const HOW_TO_TOPICS: HowToTopic[] = [
  {
    id: 'push-pull',
    title: 'Push and pull code',
    steps: [
      'Pull first, so you start from the newest version of your branch.',
      'Save your work in a commit with a short message that says what changed.',
      'Push the branch. The first push of a new branch needs -u so later pushes know where to go.',
      'If the push is refused because the branch moved, pull again, fix any conflicts, and push.',
    ],
    commands: 'git pull\ngit add -A\ngit commit -m "Say what changed"\ngit push -u origin my-branch',
  },
  {
    id: 'update-repo',
    title: 'Update a repo from main',
    steps: [
      'Fetch, so your copy knows what changed on GitHub.',
      'Bring main into your branch with a merge (safe for shared branches) or a rebase (a straight history, only on your own branch).',
      'Run the checks (type check and tests) before you push the result.',
    ],
    commands: 'git fetch origin\ngit merge origin/main\nnpx tsc --noEmit\nnpx jest',
  },
  {
    id: 'build-apk',
    title: 'Build the Android APK',
    steps: [
      'On GitHub open Actions, then the workflow "Atlantis APK", then Run workflow.',
      'Pick the branch to build.',
      'Leave Publish off for a test build. The APK is then kept on the run page under its files, and only people with access to the repo can download it.',
      'Tick Publish to put the signed APKs on the Releases page once every check passes. Tick Draft as well to read the notes and press Publish yourself.',
      'Atlantis on the phone finds the newest published release through its update check.',
    ],
  },
  {
    id: 'build-windows',
    title: 'Build the Windows app',
    steps: [
      'On GitHub open Actions, then the Windows workflow, then Run workflow, and pick the branch.',
      'Without Publish, the installer, the portable exe and the flash-drive zip are kept on the run page.',
      'To run Atlantis from a flash drive, unzip the FlashDrive zip onto the drive and open Atlantis.exe there. Chats, models and settings stay in the AtlasData folder beside it.',
      'With Publish ticked they are attached to a GitHub release.',
      'Leave the CUDA box off unless you need it: Vulkan already covers NVIDIA, AMD and Intel graphics.',
    ],
  },
  {
    id: 'publish-site',
    title: 'Publish a website',
    steps: [
      'GitHub Pages: in the repo open Settings, then Pages, set the source to Deploy from a branch and pick the branch that holds the built site (for Atlantis web this is gh-pages, which the "Build Atlantis web" workflow fills).',
      'Vercel: import the repo once on vercel.com. After that every push to the main branch publishes the site, and every other branch gets its own preview address.',
      'Check the live address after a publish, and ask Atlantis for the Vercel status if it does not change.',
    ],
  },
];

/** One topic as text, or every topic when none matches. */
export function howToText(topic?: string): string {
  const key = (topic ?? '').toLowerCase();
  const picked = HOW_TO_TOPICS.filter((t) => key && (t.id.includes(key) || t.title.toLowerCase().includes(key) || key.includes(t.id.split('-')[1] ?? t.id)));
  const list = picked.length ? picked : HOW_TO_TOPICS;
  return list.map((t) => [`## ${t.title}`, ...t.steps.map((s, i) => `${i + 1}. ${s}`), t.commands ? `\n\`\`\`\n${t.commands}\n\`\`\`` : ''].filter(Boolean).join('\n')).join('\n\n');
}

export const HOW_TO_TOOL_SPECS: ToolDefinition[] = [{
  id: 'how_to',
  name: 'how_to',
  displayName: 'How-to steps',
  description: 'The exact steps this person uses to push and pull code, update a repo, build the Android APK or Windows app, or publish a website. Use it before explaining any of these, and give the steps as it returns them.',
  icon: 'help-circle',
  parameters: {
    topic: { type: 'string', description: 'push-pull, update-repo, build-apk, build-windows or publish-site. Leave empty for all.' },
  },
}];
