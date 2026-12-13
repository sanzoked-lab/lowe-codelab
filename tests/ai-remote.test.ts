import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  askRemote,
  isRemoteConfigured,
  loadAISettings,
  saveAISettings,
  testRemote,
} from '@/lib/ai/remote';
import type { AISettings, RemoteModelConfig } from '@/lib/ai/types';

const CONFIG: RemoteModelConfig = {
  baseUrl: 'https://api.example.com/v1/',
  apiKey: 'key-123',
  model: 'classroom-model',
};

function responseWith(content: unknown): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ choices: [{ message: { content } }] }),
  } as unknown as Response;
}

function failingResponse(status: number, statusText: string): Response {
  return {
    ok: false,
    status,
    statusText,
    json: async () => ({}),
  } as unknown as Response;
}

function fakeStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AI settings', () => {
  it('returns no remote outside the browser', () => {
    expect(loadAISettings()).toEqual({ remote: null });
    expect(() => saveAISettings({ remote: CONFIG })).not.toThrow();
  });

  it('round-trips settings through localStorage', () => {
    vi.stubGlobal('window', { localStorage: fakeStorage() });
    saveAISettings({ remote: CONFIG });
    expect(loadAISettings()).toEqual({ remote: CONFIG });
    expect(isRemoteConfigured()).toBe(true);
  });

  it('survives corrupt JSON and partial settings', () => {
    const storage = fakeStorage();
    vi.stubGlobal('window', { localStorage: storage });

    storage.setItem('lowe-codelab:ai-settings:v1', '{not json');
    expect(loadAISettings()).toEqual({ remote: null });

    storage.setItem(
      'lowe-codelab:ai-settings:v1',
      JSON.stringify({ remote: { baseUrl: 'https://api.example.com', apiKey: '', model: 'm' } }),
    );
    expect(loadAISettings()).toEqual({ remote: null });
    expect(isRemoteConfigured({ remote: null })).toBe(false);
  });

  it('requires a base URL, an API key and a model', () => {
    expect(isRemoteConfigured({ remote: null })).toBe(false);
    expect(isRemoteConfigured({ remote: { baseUrl: '   ', apiKey: 'k', model: 'm' } })).toBe(false);
    expect(isRemoteConfigured({ remote: { baseUrl: 'https://x', apiKey: '', model: 'm' } })).toBe(false);
    expect(isRemoteConfigured({ remote: { baseUrl: 'https://x', apiKey: 'k', model: '' } })).toBe(false);
    expect(isRemoteConfigured({ remote: CONFIG })).toBe(true);
    const settings: AISettings = { remote: CONFIG };
    expect(isRemoteConfigured(settings)).toBe(true);
  });
});

describe('askRemote', () => {
  it('posts to the chat completions endpoint and parses the reply', async () => {
    const fetchMock = vi.fn(async () => responseWith('  OK  '));
    const reply = await askRemote(
      [
        { role: 'system', content: 'You are a tutor.' },
        { role: 'user', content: 'Reply with OK' },
      ],
      CONFIG,
      fetchMock as unknown as typeof fetch,
    );

    expect(reply).toBe('OK');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer key-123');
    expect(headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(init.body)) as {
      model: string;
      temperature: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe('classroom-model');
    expect(body.temperature).toBe(0.2);
    expect(body.messages).toHaveLength(2);
  });

  it('throws a clear error on a non-2xx response', async () => {
    const fetchMock = vi.fn(async () => failingResponse(500, 'Internal Server Error'));
    await expect(
      askRemote([{ role: 'user', content: 'hi' }], CONFIG, fetchMock as unknown as typeof fetch),
    ).rejects.toThrow(/failed.*500/i);
  });

  it('throws on malformed JSON', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => {
        throw new SyntaxError('bad json');
      },
    })) as unknown as typeof fetch;
    await expect(askRemote([{ role: 'user', content: 'hi' }], CONFIG, fetchMock)).rejects.toThrow(/malformed JSON/i);
  });

  it('throws on an empty response body', async () => {
    const fetchMock = vi.fn(async () => responseWith('   ')) as unknown as typeof fetch;
    await expect(askRemote([{ role: 'user', content: 'hi' }], CONFIG, fetchMock)).rejects.toThrow(/empty response/i);
  });

  it('throws a timeout message when the request aborts', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    const fetchMock = vi.fn(async () => {
      throw abort;
    }) as unknown as typeof fetch;
    await expect(askRemote([{ role: 'user', content: 'hi' }], CONFIG, fetchMock)).rejects.toThrow(/timed out/i);
  });

  it('refuses to run without a complete configuration', async () => {
    const fetchMock = vi.fn(async () => responseWith('OK'));
    await expect(
      askRemote([{ role: 'user', content: 'hi' }], { baseUrl: '', apiKey: 'k', model: 'm' }, fetchMock as unknown as typeof fetch),
    ).rejects.toThrow(/not configured/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('testRemote', () => {
  it('reports success without throwing', async () => {
    const fetchMock = vi.fn(async () => responseWith('OK')) as unknown as typeof fetch;
    const result = await testRemote(CONFIG, fetchMock);
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/connected/i);
    expect(result.message).toMatch(/OK/);
  });

  it('reports failure without throwing', async () => {
    const fetchMock = vi.fn(async () => failingResponse(401, 'Unauthorized')) as unknown as typeof fetch;
    const result = await testRemote(CONFIG, fetchMock);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/401|Unauthorized/);
  });

  it('rejects incomplete settings before calling the network', async () => {
    const fetchMock = vi.fn(async () => responseWith('OK'));
    const result = await testRemote({ baseUrl: 'https://x', apiKey: '', model: 'm' }, fetchMock as unknown as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/required|configured/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
