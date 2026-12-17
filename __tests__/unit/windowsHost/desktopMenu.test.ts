/** The Windows menu shows shortcuts that the page handles; each one must be the same key the page listens for. */
import { SHORTCUTS, normaliseCombo } from '../../../src/navigation/keyboardShortcuts';
import { ACTION_HANDLERS } from '../../../src/navigation/shortcutActions';

const { createApplicationMenu } = require('../../../desktop/lib/applicationMenu.cjs');

interface Item { label?: string; role?: string; accelerator?: string; click?: () => void; submenu?: Item[] }

/** 'CmdOrCtrl+Shift+N' becomes 'mod+shift+n', the page's own spelling. */
function toCombo(accelerator: string): string {
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  const has = (m: string) => parts.some((p) => p.toLowerCase() === m);
  return normaliseCombo({ key, metaOrCtrl: has('cmdorctrl') || has('ctrl'), alt: has('alt'), shift: has('shift') });
}

it('lists only shortcuts the page handles, for the same action, and every action has a handler', () => {
  const sent: string[] = [];
  const menu: Item[] = createApplicationMenu({ sendAction: (a: string) => sent.push(a), openDataFolder: () => undefined, openGitHub: () => undefined });
  const walk = (items: Item[]): Item[] => items.flatMap((i) => [i, ...walk(i.submenu ?? [])]);
  for (const item of walk(menu)) {
    if (!item.click || item.role) continue;
    sent.length = 0;
    item.click();
    if (!sent.length) continue; // Help items that open a folder or a link
    const action = sent[0];
    expect(ACTION_HANDLERS[action as keyof typeof ACTION_HANDLERS]).toBeDefined();
    if (item.accelerator) expect([item.label, SHORTCUTS[toCombo(item.accelerator)]]).toEqual([item.label, action]);
  }
});
