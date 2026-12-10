/**
 * The OpenClaw gateway on the user's computer: its address is ordinary settings, its token lives in the keychain
 * like the other keys. Also the one transport the app uses, so every screen sends requests the same way.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import { askOpenClaw, type ChatMessage, type OpenClawConnection, type OpenClawResult } from './openclawClient';

const ADDRESS_KEY = 'atlas-openclaw-address';
const AGENT_KEY = 'atlas-openclaw-agent';
const SERVICE = 'ai.offgridmobile.openclaw';
/** A reply from a model on a computer can take a while; past this the request is reported as unreachable. */
export const OPENCLAW_TIMEOUT_MS = 120_000;

export async function loadOpenClawConnection(): Promise<OpenClawConnection | null> {
  const baseUrl = (await AsyncStorage.getItem(ADDRESS_KEY)) ?? '';
  if (!baseUrl) return null;
  const agent = (await AsyncStorage.getItem(AGENT_KEY)) ?? '';
  let token = '';
  try {
    const credentials = await Keychain.getGenericPassword({ service: SERVICE });
    token = credentials ? credentials.password : '';
  } catch {
    token = '';
  }
  return { baseUrl, token, agent };
}

export async function saveOpenClawConnection(connection: OpenClawConnection): Promise<void> {
  await AsyncStorage.setItem(ADDRESS_KEY, connection.baseUrl.trim());
  await AsyncStorage.setItem(AGENT_KEY, (connection.agent ?? '').trim());
  const token = connection.token.trim();
  if (!token) {
    await Keychain.resetGenericPassword({ service: SERVICE });
    return;
  }
  await Keychain.setGenericPassword('openclaw', token, { service: SERVICE, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
}

/** The real network transport: fetch with a time limit. Tests replace fetch at the device boundary. */
export async function fetchTransport(url: string, init: { method: string; headers: Record<string, string>; body: string }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENCLAW_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { status: response.status, text: () => response.text() };
  } finally {
    clearTimeout(timer);
  }
}

/** Sends messages to the saved gateway. Returns the reason when no gateway is saved yet. */
export async function askSavedOpenClaw(messages: ChatMessage[]): Promise<OpenClawResult> {
  const connection = await loadOpenClawConnection();
  if (!connection) return { ok: false, reason: 'bad-address', message: 'Save the OpenClaw address first.' };
  return askOpenClaw(connection, messages, fetchTransport);
}
