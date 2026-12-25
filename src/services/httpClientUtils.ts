import { logIgnored } from '../utils/logIgnored';
/**
 * HTTP Client Utilities - image conversion, network validation, endpoint testing
 */

function mimeTypeFromExtension(ext: string | undefined): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

/** A host-only endpoint label for diagnostics; strips credentials, path, query and fragment. */
export function safeEndpointForLog(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    return `${url.protocol}//${url.host}`;
  } catch { return '[invalid endpoint]'; }
}

async function fetchBlobAsBase64(uri: string): Promise<string> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.status}`);
  }
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read image as base64'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Convert image URI to base64 data URL
 */
export async function imageToBase64DataUrl(uri: string): Promise<string> {
  // Handle already-encoded data URLs
  if (uri.startsWith('data:')) {
    return uri;
  }

  // Handle file:// URIs (React Native)
  const RNFS = require('react-native-fs');
  // /atlas/ is the app's virtual file system (screenshots and files saved by the desktop shell).
  if (uri.startsWith('file://') || uri.startsWith(RNFS.DocumentDirectoryPath) || uri.startsWith('/atlas/')) {
    const filePath = uri.replace('file://', '');
    const exists = await RNFS.exists(filePath);
    if (!exists) {
      throw new Error(`Image file not found: ${filePath}`);
    }
    const base64 = await RNFS.readFile(filePath, 'base64');
    const ext = filePath.split('.').pop()?.toLowerCase();
    return `data:${mimeTypeFromExtension(ext)};base64,${base64}`;
  }

  // Handle http:// or https:// URIs — download and convert
  if (uri.startsWith('http://') || uri.startsWith('https://')) {
    return fetchBlobAsBase64(uri);
  }

  // For other URIs (content://, ph://, etc.), try fetch
  try {
    return await fetchBlobAsBase64(uri);
  } catch {
    throw new Error(`Unsupported image URI: ${uri}`);
  }
}

/**
 * Validate that an endpoint is on a private network
 * Returns true for private IPs, false for public internet addresses
 */
/** The four numbers of a strict dotted IPv4 address (each 0-255), or null for anything else. */
function ipv4Parts(hostname: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return null;
  const parts = match.slice(1).map((part) => Number(part));
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

export function isPrivateNetworkEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    const hostname = url.hostname;

    // localhost (including IPv6 localhost with brackets)
    if (hostname === 'localhost' || hostname === '::1' || hostname === '[::1]') {
      return true;
    }

    // Private and loopback IPv4 ranges, checked as a real dotted address so a public host name
    // that merely starts with the same text (192.168.example.com) is not treated as local.
    const ip = ipv4Parts(hostname);
    if (ip) {
      const [first, second] = ip;
      return first === 127 || first === 10 ||
        (first === 172 && second >= 16 && second <= 31) ||
        (first === 192 && second === 168) ||
        (first === 169 && second === 254);
    }

    // .local (mDNS/Bonjour)
    return hostname.endsWith('.local');
  } catch {
    // Invalid URL - be conservative
    return false;
  }
}

/**
 * Check if endpoint URL is valid and reachable
 */
export async function testEndpoint(
  endpoint: string,
  timeout: number = 5000,
  apiKey?: string,
): Promise<{ success: boolean; error?: string; latency?: number }> {
  const startTime = Date.now();

  try {
    // Normalize endpoint (remove trailing slashes)
    let url = endpoint;
    while (url.endsWith('/')) url = url.slice(0, -1);

    const authHeaders: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) authHeaders.Authorization = `Bearer ${apiKey}`;

    const fetchHealth = async (target: string) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);
      try {
        return await fetch(target, {
          method: 'GET',
          signal: controller.signal,
          headers: authHeaders,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    };

    // Try the OpenAI-compatible model endpoint first.
    const response = await fetchHealth(`${url}/v1/models`);
    const latency = Date.now() - startTime;

    if (!response.ok) {
      // Try alternate health endpoints. Each fallback gets a fresh controller;
      // an aborted controller cannot be reused and every fallback needs its own timeout.
      const altUrls = ['/api/tags', '/health', '/'];
      for (const alt of altUrls) {
        try {
          const altResponse = await fetchHealth(`${url}${alt}`);
          if (altResponse.ok) {
            return { success: true, latency: Date.now() - startTime };
          }
        } catch (skippedError) { /* Continue to next */ logIgnored('httpClientUtils.ts line 159')(skippedError); }
      }

      return {
        success: false,
        error: `Server returned ${response.status}`,
        latency,
      };
    }

    return { success: true, latency };
  } catch (error) {
    const latency = Date.now() - startTime;
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      latency,
    };
  }
}

async function checkOllamaEndpoint(
  url: string,
  timeout: number,
  apiKey?: string,
): Promise<{ type: string } | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    // Use origin only to avoid double-path when endpoint already has a prefix (e.g. /api)
    const origin = new URL(url).origin;
    const headers: Record<string, string> = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    let response: Response;
    try {
      response = await fetch(`${origin}/api/tags`, { signal: controller.signal, headers });
    } finally {
      clearTimeout(timeoutId);
    }
    if (response.ok) return { type: 'ollama' };
  } catch (skippedError) { /* Not Ollama */ logIgnored('httpClientUtils.ts line 201')(skippedError); }
  return null;
}

async function checkLmStudioEndpoint(
  url: string,
  timeout: number,
  apiKey?: string,
): Promise<{ type: string } | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    const headers: Record<string, string> = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    let response: Response;
    try {
      response = await fetch(`${url}/v1/models`, { signal: controller.signal, headers });
    } finally {
      clearTimeout(timeoutId);
    }
    if (response.ok) {
      const data = await response.json();
      if (data?.data?.some?.((m: { id: string }) => m.id?.includes('gguf'))) {
        return { type: 'lmstudio' };
      }
    }
  } catch (skippedError) { /* Not LM Studio */ logIgnored('httpClientUtils.ts line 229')(skippedError); }
  return null;
}

/**
 * Detect server type from endpoint
 */
export async function detectServerType(
  endpoint: string,
  timeout: number = 5000,
  apiKey?: string,
): Promise<{ type: string; version?: string } | null> {
  try {
    let url = endpoint;
    while (url.endsWith('/')) url = url.slice(0, -1);

    // Try OpenAI-style version endpoint
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const headers: Record<string, string> = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const response = await fetch(`${url}/v1/models`, { signal: controller.signal, headers });
      clearTimeout(timeoutId);

      if (response.ok) {
        const server = response.headers.get('server') || '';
        if (server.toLowerCase().includes('ollama')) {
          return { type: 'ollama' };
        }
        try {
          const data = await response.json();
          if (data?.object === 'list' || Array.isArray(data?.data)) {
            return { type: 'openai-compatible' };
          }
        } catch (skippedError) { /* Can't parse, assume generic */ logIgnored('httpClientUtils.ts line 267')(skippedError); }
      }
    } catch {
      clearTimeout(timeoutId);
    }

    const ollamaResult = await checkOllamaEndpoint(url, timeout, apiKey);
    if (ollamaResult) return ollamaResult;

    return await checkLmStudioEndpoint(url, timeout, apiKey);
  } catch {
    return null;
  }
}
