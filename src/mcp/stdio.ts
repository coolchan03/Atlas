/**
 * Local (stdio) MCP servers run as a child program on the computer. Only the Windows app can start a program, so this file
 * forwards each JSON-RPC message to the desktop host (desktop/lib/mcpStdio.cjs) through `atlasHost.ext`. On the phone
 * there is no host, and the server screen says that local servers need the Windows app.
 */
export interface McpStdioConfig {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

type ExtHost = { ext?: (name: string, req?: Record<string, unknown>) => Promise<any> };

function host(): ExtHost | undefined {
  return (globalThis as { atlasHost?: ExtHost }).atlasHost;
}

/** True in the Windows app build, which can start a local server program. */
export function desktopStdioAvailable(): boolean {
  return typeof host()?.ext === 'function';
}

/** Sends one JSON-RPC message to the local server and returns its reply object (`{ result }` or `{ error }`). */
export async function stdioRpc(server: McpStdioConfig, payload: Record<string, unknown>): Promise<any> {
  const ext = host()?.ext;
  if (!ext) throw new Error('Local MCP servers run only in the Windows app. Use a web address on this device.');
  return ext('mcp:request', { server, payload });
}
