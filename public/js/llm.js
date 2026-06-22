/*
 * LLM transport layer.
 *
 * Speaks two dialects:
 *   - OpenAI Chat Completions  (OpenAI, Google, xAI, Groq, OpenRouter, NanoGPT, custom)
 *   - Anthropic Messages       (Anthropic)
 *
 * Streams tokens back via onToken(). Everything is routed through the local
 * /api/proxy so the browser never hits a CORS wall.
 *
 * Design note on parameters: by default we send a minimal payload (model +
 * messages + stream) because newer reasoning models are picky and reject
 * extras like `temperature` or `max_tokens`. Optional knobs are only included
 * when the player explicitly sets them. Anthropic is the exception — its API
 * requires max_tokens, so we always send a sensible default there.
 */

function buildOpenAIPayload(cfg, messages) {
  const payload = {
    model: cfg.model,
    messages: messages.map(m => ({ role: m.role, content: m.content })),
    stream: true,
  };
  if (cfg.temperature != null && cfg.temperature !== '') payload.temperature = Number(cfg.temperature);
  if (cfg.maxTokens) payload.max_tokens = Number(cfg.maxTokens);
  return payload;
}

function buildAnthropicPayload(cfg, messages) {
  const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const turns = messages
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .map(m => ({ role: m.role, content: m.content }));
  const payload = {
    model: cfg.model,
    system: sys || undefined,
    messages: turns,
    max_tokens: cfg.maxTokens ? Number(cfg.maxTokens) : 4096,
    stream: true,
  };
  if (cfg.temperature != null && cfg.temperature !== '') payload.temperature = Number(cfg.temperature);
  return payload;
}

// Extract incremental text from a parsed SSE data object, for either dialect.
function extractDelta(obj, style) {
  if (style === 'anthropic') {
    if (obj.type === 'content_block_delta' && obj.delta) {
      return obj.delta.text || obj.delta.partial_json || '';
    }
    return '';
  }
  // openai
  const choice = obj.choices && obj.choices[0];
  if (!choice) return '';
  const d = choice.delta || {};
  return d.content || '';
}

/**
 * Stream a chat completion.
 * @param cfg {providerId, baseUrl, apiKey, model, maxTokens?, temperature?}
 * @param messages [{role, content}]
 * @param handlers {onToken(text), onDone(fullText), onError(err), signal}
 */
async function streamChat(cfg, messages, handlers = {}) {
  const provider = PROVIDERS[cfg.providerId];
  if (!provider) return handlers.onError && handlers.onError(new Error('Unknown provider'));

  const style = provider.apiStyle;
  const base = cfg.baseUrl.replace(/\/$/, '');
  const url = style === 'anthropic' ? `${base}/messages` : `${base}/chat/completions`;
  const headers = provider.buildHeaders(cfg.apiKey);
  const body = style === 'anthropic' ? buildAnthropicPayload(cfg, messages) : buildOpenAIPayload(cfg, messages);

  let res;
  try {
    res = await fetch('/api/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, method: 'POST', headers, body }),
      signal: handlers.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') return;
    return handlers.onError && handlers.onError(new Error('Network error: ' + e.message));
  }

  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => '');
    let msg = `Provider error ${res.status}`;
    try { const j = JSON.parse(txt); msg += ': ' + (j.error?.message || j.error || j.message || txt.slice(0, 300)); }
    catch { if (txt) msg += ': ' + txt.slice(0, 300); }
    return handlers.onError && handlers.onError(new Error(msg));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  const flushLine = (line) => {
    line = line.trim();
    if (!line || !line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return;
    let obj;
    try { obj = JSON.parse(data); } catch { return; }
    if (obj.error) { handlers.onError && handlers.onError(new Error(obj.error.message || JSON.stringify(obj.error))); return; }
    const piece = extractDelta(obj, style);
    if (piece) { full += piece; handlers.onToken && handlers.onToken(piece, full); }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        flushLine(line);
      }
    }
    if (buffer) flushLine(buffer);
  } catch (e) {
    if (e.name === 'AbortError') return;
    return handlers.onError && handlers.onError(e);
  }

  if (!full.trim()) {
    return handlers.onError && handlers.onError(new Error('The model returned an empty response. Try another model or check your key/credits.'));
  }
  handlers.onDone && handlers.onDone(full);
}

window.streamChat = streamChat;
