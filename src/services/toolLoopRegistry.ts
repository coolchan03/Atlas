/** Late-bound tool-loop runner so delegation and roles do not import the full generation loop. */
let runner: ((ctx: any) => Promise<any>) | undefined;
export function registerToolLoopRunner(fn: (ctx: any) => Promise<any>): void { runner = fn; }
export async function runRegisteredToolLoop(ctx: any): Promise<any> {
  if (!runner) {
    // Load the real loop on first use so callers do not need a static import of the full loop.
    try {
      const moduleName = './generation' + 'ToolLoop';
      require(moduleName);
    } catch { /* the loop could not load */ }
  }
  if (!runner) throw new Error('The tool loop is not ready.');
  return runner(ctx);
}
