/**
 * Hosted remote AI providers and the real page where a person makes an API key. A hosted endpoint needs
 * a key before Atlantis can test or save it; local servers (Ollama, LM Studio, a LAN address) need none.
 */
export interface CloudProviderKeyPage {
  id: string;
  name: string;
  /** HTTPS page where the person gets an API key. */
  url: string;
}

interface ProviderDef extends CloudProviderKeyPage {
  /** Host names (and their subdomains) that belong to this provider. Local or unknown hosts do not match. */
  domains: string[];
}

const PROVIDERS: ProviderDef[] = [
  { id: 'openai', name: 'OpenAI', url: 'https://platform.openai.com/api-keys', domains: ['openai.com'] },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/settings/keys', domains: ['openrouter.ai'] },
  { id: 'groq', name: 'Groq', url: 'https://console.groq.com/keys', domains: ['groq.com'] },
  { id: 'anthropic', name: 'Anthropic', url: 'https://platform.claude.com/keys/api-keys', domains: ['anthropic.com', 'claude.com'] },
  { id: 'gemini', name: 'Google Gemini', url: 'https://aistudio.google.com/apikey', domains: ['generativelanguage.googleapis.com'] },
  { id: 'mistral', name: 'Mistral', url: 'https://console.mistral.ai/api-keys', domains: ['mistral.ai'] },
];

/** Real key pages for the hosted providers people commonly add as remote servers. */
export const CLOUD_PROVIDER_KEY_PAGES: CloudProviderKeyPage[] = PROVIDERS.map(({ id, name, url }) => ({ id, name, url }));

/** The hosted provider that owns this endpoint host, or null for a local or unknown server. */
export function hostedProviderForEndpoint(endpoint: string): CloudProviderKeyPage | null {
  try {
    const parsed = new URL(String(endpoint ?? '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const found = PROVIDERS.find((provider) => provider.domains.some((domain) => host === domain || host.endsWith(`.${domain}`)));
    return found ? { id: found.id, name: found.name, url: found.url } : null;
  } catch {
    return null;
  }
}
