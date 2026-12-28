/**
 * Remembers MCP tool writes by idempotency key so a retry cannot send the same write twice. A reply that was lost
 * after the request left (timeout, cancel or lost network) is marked "unknown": the person must check the server
 * before the action can run again. Results stay in memory only; persisted records hold status and tool name.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { callServerTool, type McpConnection } from './client';

export type McpCallStatus = 'done' | 'unknown' | 'failed';
interface StoredCall { status: McpCallStatus; tool: string; at: number }

interface LedgerState {
  calls: Record<string, StoredCall>;
}

/** The persisted status of each MCP write key. */
export const useMcpCallLedger = create<LedgerState>()(persist(() => ({ calls: {} }), {
  name: 'atlas-mcp-call-ledger',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ calls: s.calls }),
}));

const results = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();

/** A plain error with a recovery step the person can follow. */
export class McpRecoveryError extends Error {
  constructor(message: string) { super(message); this.name = 'McpRecoveryError'; }
}

/** True when an error happened after the server may have received and run the write. */
export function isUncertainWriteError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /did not answer in time|call was stopped|Could not reach the server|network|ECONN|fetch failed/i.test(message);
}

function setStatus(key: string, status: McpCallStatus, tool: string): void {
  useMcpCallLedger.setState((state) => ({ calls: { ...state.calls, [key]: { status, tool, at: Date.now() } } }));
}

/**
 * Calls one MCP tool with an idempotency key. A finished key returns the same result; a key that is still running
 * shares one request; an unknown or already-finished key from an earlier run refuses to write again.
 */
export async function callServerToolOnce(
  connection: McpConnection,
  call: { idempotencyKey: string; name: string; arguments: Record<string, unknown>; signal?: AbortSignal },
): Promise<string> {
  const key = call.idempotencyKey.trim();
  if (!key) throw new Error('An idempotency key is needed for an MCP write call.');
  if (call.signal?.aborted) throw new Error('The call was stopped.');
  const existing = inFlight.get(key);
  if (existing) return existing;
  const cached = results.get(key);
  if (cached !== undefined) return cached;
  const known = useMcpCallLedger.getState().calls[key];
  if (known?.status === 'done') {
    throw new McpRecoveryError('This action already finished. It was not sent again. Check the result on the server before you start a new action.');
  }
  if (known?.status === 'unknown') {
    throw new McpRecoveryError('The earlier action may have finished before the connection was lost. Check the server result, then resolve this action before you run it again.');
  }
  const request = (async () => {
    try {
      const text = await callServerTool(connection, { name: call.name, arguments: call.arguments, signal: call.signal });
      results.set(key, text);
      setStatus(key, 'done', call.name);
      return text;
    } catch (error) {
      setStatus(key, isUncertainWriteError(error) ? 'unknown' : 'failed', call.name);
      throw error;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, request);
  return request;
}

/** After the person checks the server, allows an unknown or failed key to run again. */
export function resolveMcpCall(idempotencyKey: string): void {
  const key = idempotencyKey.trim();
  results.delete(key);
  useMcpCallLedger.setState((state) => {
    const { [key]: _removed, ...calls } = state.calls;
    return { calls };
  });
}

/** The saved status for a key, or undefined when the key was never seen. */
export function mcpCallStatus(idempotencyKey: string): McpCallStatus | undefined {
  return useMcpCallLedger.getState().calls[idempotencyKey.trim()]?.status;
}

/** Clears memory and saved status (used by tests). */
export function clearMcpCallLedger(): void {
  results.clear();
  inFlight.clear();
  useMcpCallLedger.setState({ calls: {} });
}
