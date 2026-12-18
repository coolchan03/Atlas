/** The nav bar never offers the Compass in the Windows app (device feedback row 27). Pure rules: no mocks of our code. */
import { resolveShellNav } from '../../src/utils/navBar';

afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('offers the Compass in the nav bar on the web build and never in the Windows app', () => {
  const web = resolveShellNav(undefined, []);
  expect(web.order).toContain('compass');

  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const windows = resolveShellNav(undefined, []);
  expect(windows.order).not.toContain('compass');
  expect(windows.visible).not.toContain('compass');
});
