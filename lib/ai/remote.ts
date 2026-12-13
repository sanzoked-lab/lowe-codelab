/**
 * Lowe CodeLab — optional remote model plumbing.
 *
 * The classroom must stay useful offline, so nothing here runs unless the
 * teacher explicitly saves a base URL, API key and model name. Settings live
 * in localStorage and are validated on the way in and on the way out; corrupt
 * or partial data degrades to "no remote" instead of throwing.
 *
 * The key is only ever sent as an Authorization header. It is never logged.
 */

import type { AISettings, RemoteModelConfig } from './types';

const STORAGE_KEY = 'lowe-codelab:ai-settings:v1';
const REQUEST_TIMEOUT_MS = 30_000;

interface RemoteMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeConfig(value: unknown): RemoteModelConfig | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (!isNonEmptyString(record.baseUrl) || !isNonEmptyString(record.apiKey) || !isNonEmptyString(record.model)) {
    return null;
  }
  return {
    baseUrl: record.baseUrl.trim(),
    apiKey: record.apiKey.trim(),
    model: record.model.trim(),
  };
}

export function loadAISettings(): AISettings {
  if (typeof window === 'undefined') return { remote: null };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { remote: null };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { remote: null };
    const remote = normalizeConfig((parsed as { remote?: unknown }).remote);
    return { remote };
  } catch {
    // Corrupt JSON or blocked storage: behave as if nothing is configured.
    return { remote: null };
  }
}

export function saveAISettings(settings: AISettings): void {
  if (typeof window === 'undefined') return;
  try {
    const remote = normalizeConfig(settings?.remote);
    const payload: AISettings = { remote };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage can be full or blocked (private mode). The app still works in memory.
  }
}

export function isRemoteConfigured(settings?: AISettings): boolean {
  const resolved = settings ?? loadAISettings();
  const config = resolved.remote;
  return Boolean(
    config && isNonEmptyString(config.baseUrl) && isNonEmptyString(config.apiKey) && isNonEmptyString(config.model),
  );
}

function assertConfig(config: RemoteModelConfig | null | undefined): asserts config is RemoteModelConfig {
  if (!config || !isNonEmptyString(config.baseUrl) || !isNonEmptyString(config.apiKey) || !isNonEmptyString(config.model)) {
    throw new Error('Remote model is not configured. Add a base URL, API key and model in AI settings first.');
  }
}

function endpointFor(baseUrl: string): string {
  return `${baseUrl.trim().replace(/\/+$/, '')}/chat/completions`;
}

/**
 * Ask the configured OpenAI-compatible chat endpoint for a completion.
 * Throws a readable Error on missing configuration, a non-2xx response,
 * malformed JSON, an empty answer or a timeout.
 */
export async function askRemote(
  messages: RemoteMessage[],
  config: RemoteModelConfig,
  fetchImpl?: typeof fetch,
): Promise<string> {
  assertConfig(config);
  const doFetch = fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (typeof doFetch !== 'function') {
    throw new Error('No fetch implementation is available in this environment.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await doFetch(endpointFor(config.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const status = response.statusText ? `${response.status} ${response.statusText}` : `${response.status}`;
      throw new Error(`Remote model request failed (${status}). Check the base URL, API key and model name.`);
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new Error('Remote model returned malformed JSON.');
    }
    const choices = (data as { choices?: unknown }).choices;
    const first = Array.isArray(choices) ? (choices[0] as { message?: { content?: unknown } } | undefined) : undefined;
    const content = first?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Remote model returned an empty response.');
    }
    return content.trim();
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Remote model request timed out after 30 seconds.');
    }
    if (error instanceof Error) throw error;
    throw new Error('Remote model request failed for an unknown reason.');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send a tiny probe message so the settings panel can show a definite
 * "connected / not connected" state without ever throwing.
 */
export async function testRemote(
  config: RemoteModelConfig,
  fetchImpl?: typeof fetch,
): Promise<{ ok: boolean; message: string }> {
  if (!config || !isNonEmptyString(config.baseUrl) || !isNonEmptyString(config.apiKey) || !isNonEmptyString(config.model)) {
    return { ok: false, message: 'Base URL, API key and model are all required before the remote model can be tested.' };
  }
  try {
    const reply = await askRemote([{ role: 'user', content: 'Reply with OK' }], config, fetchImpl);
    const shown = reply.length > 120 ? `${reply.slice(0, 117)}...` : reply;
    return { ok: true, message: `Connected. The model replied: ${shown}` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'The remote model could not be reached.' };
  }
}
