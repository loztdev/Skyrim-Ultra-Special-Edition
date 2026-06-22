/*
 * Provider catalog for Skyrim Ultra Special Edition.
 *
 * Every provider here exposes an OpenAI-compatible Chat Completions endpoint
 * except Anthropic, which uses its own Messages API (apiStyle: 'anthropic').
 *
 * The app ALWAYS tries to fetch the live model list from the provider's
 * /models endpoint so you get today's models, not a stale hard-coded list.
 * The `fallbackModels` arrays below are only used if that live fetch fails
 * (no network, key without list permission, etc). They were last refreshed
 * June 2026 — treat the live "Load models" button as the source of truth.
 */

const PROVIDERS = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    apiStyle: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPrefixHint: 'sk-...',
    buildHeaders: (key) => ({ 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' }),
    defaultModel: 'gpt-5.5',
    fallbackModels: ['gpt-5.5', 'gpt-5.5-pro', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5', 'gpt-4.1', 'gpt-4.1-mini'],
  },

  anthropic: {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    apiStyle: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyPrefixHint: 'sk-ant-...',
    buildHeaders: (key) => ({
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    }),
    defaultModel: 'claude-opus-4-8',
    fallbackModels: ['claude-opus-4-8', 'claude-sonnet-4-6', 'claude-haiku-4-5', 'claude-fable-5'],
  },

  google: {
    id: 'google',
    label: 'Google (Gemini)',
    apiStyle: 'openai',
    // Gemini ships an OpenAI-compatible surface here.
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPrefixHint: 'AIza...',
    buildHeaders: (key) => ({ 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' }),
    defaultModel: 'gemini-3.5-flash',
    fallbackModels: ['gemini-3.5-flash', 'gemini-3.1-pro', 'gemini-3-flash', 'gemini-3.1-flash-lite'],
  },

  xai: {
    id: 'xai',
    label: 'xAI (Grok)',
    apiStyle: 'openai',
    defaultBaseUrl: 'https://api.x.ai/v1',
    keyUrl: 'https://console.x.ai',
    keyPrefixHint: 'xai-...',
    buildHeaders: (key) => ({ 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' }),
    defaultModel: 'grok-4.3',
    fallbackModels: ['grok-4.3', 'grok-4', 'grok-4.1-fast', 'grok-3', 'grok-3-mini'],
  },

  groq: {
    id: 'groq',
    label: 'Groq',
    apiStyle: 'openai',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    keyPrefixHint: 'gsk_...',
    buildHeaders: (key) => ({ 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' }),
    defaultModel: 'openai/gpt-oss-120b',
    fallbackModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.6-27b', 'moonshotai/kimi-k2-instruct'],
  },

  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (400+ models)',
    apiStyle: 'openai',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/keys',
    keyPrefixHint: 'sk-or-...',
    buildHeaders: (key) => ({
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://localhost',
      'X-Title': 'Skyrim Ultra Special Edition',
    }),
    defaultModel: 'anthropic/claude-opus-4.8',
    fallbackModels: [
      'anthropic/claude-opus-4.8',
      'openai/gpt-5.5',
      'google/gemini-3.5-flash',
      'x-ai/grok-4.3',
      'deepseek/deepseek-chat',
      'meta-llama/llama-4-maverick',
    ],
  },

  nanogpt: {
    id: 'nanogpt',
    label: 'NanoGPT (500+ models)',
    apiStyle: 'openai',
    defaultBaseUrl: 'https://nano-gpt.com/api/v1',
    keyUrl: 'https://nano-gpt.com/api',
    keyPrefixHint: 'your NanoGPT key',
    buildHeaders: (key) => ({ 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' }),
    defaultModel: 'chatgpt-4o-latest',
    fallbackModels: ['chatgpt-4o-latest', 'claude-opus-4-8', 'gemini-3.5-flash', 'deepseek-ai/DeepSeek-V3'],
  },

  custom: {
    id: 'custom',
    label: 'Custom (any OpenAI-compatible API)',
    apiStyle: 'openai',
    defaultBaseUrl: '',
    keyUrl: '',
    keyPrefixHint: 'your API key',
    buildHeaders: (key) => (key ? { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }),
    defaultModel: '',
    fallbackModels: [],
  },
};

// ---- Networking helpers (everything goes through the local /api/proxy) ----

async function proxyFetch({ url, method = 'POST', headers = {}, body = null }) {
  const res = await fetch('/api/proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, method, headers, body }),
  });
  return res;
}

// Fetch the live model list for a provider. Returns an array of model id strings.
async function fetchModels(provider, baseUrl, apiKey) {
  const url = `${baseUrl.replace(/\/$/, '')}/models`;
  const res = await proxyFetch({ url, method: 'GET', headers: provider.buildHeaders(apiKey) });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Model list failed (${res.status}). ${txt.slice(0, 200)}`);
  }
  const json = await res.json();
  // OpenAI shape: { data: [{id}] }. Anthropic: { data: [{id, display_name}] }. Google: { data:[{id}] }.
  let list = [];
  if (Array.isArray(json.data)) list = json.data;
  else if (Array.isArray(json.models)) list = json.models; // some providers
  else if (Array.isArray(json)) list = json;

  const ids = list
    .map(m => (typeof m === 'string' ? m : (m.id || m.name || m.model)))
    .filter(Boolean)
    .map(id => id.replace(/^models\//, '')); // Gemini sometimes prefixes "models/"

  // de-dupe, keep order
  return [...new Set(ids)];
}

window.PROVIDERS = PROVIDERS;
window.proxyFetch = proxyFetch;
window.fetchModels = fetchModels;
