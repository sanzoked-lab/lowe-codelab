import type { AppData } from '@/lib/data/types';

export interface CloudUser {
  id: string;
  email: string;
  name: string;
  role: 'teacher' | 'student';
}

export interface CloudClass {
  id: string;
  name: string;
  joinCode: string;
  role: 'teacher' | 'student';
}

export interface CloudSession {
  baseUrl: string;
  token: string;
  user: CloudUser;
  classroom: CloudClass;
}

export interface CloudWorkspace {
  data: AppData | null;
  version: number;
  role: 'teacher' | 'student';
}

export interface ExecuteResult {
  ok: boolean;
  compiled: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timeMs: number;
  mode: 'local' | 'docker';
}

export class CloudError extends Error {
  status: number;
  code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    if (typeof window !== 'undefined') return window.location.origin;
    return '';
  }
  return trimmed;
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT';
    token?: string;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    throw new CloudError(
      0,
      error instanceof Error
        ? `Cannot reach the classroom server (${error.message}).`
        : 'Cannot reach the classroom server.',
      'network_error',
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const record = (payload ?? {}) as { error?: string; code?: string };
    throw new CloudError(
      response.status,
      record.error ?? `Server returned ${response.status}.`,
      record.code ?? null,
    );
  }
  return payload as T;
}

export async function registerCloud(input: {
  baseUrl: string;
  email: string;
  password: string;
  name: string;
  role: 'teacher' | 'student';
  className?: string;
  joinCode?: string;
}): Promise<CloudSession> {
  const baseUrl = normalizeBaseUrl(input.baseUrl);
  const result = await request<{ token: string; user: CloudUser; class: CloudClass }>(
    baseUrl,
    '/api/auth/register',
    {
      method: 'POST',
      body: {
        email: input.email,
        password: input.password,
        name: input.name,
        role: input.role,
        className: input.className,
        joinCode: input.joinCode,
      },
    },
  );
  return { baseUrl, token: result.token, user: result.user, classroom: result.class };
}

export async function loginCloud(input: {
  baseUrl: string;
  email: string;
  password: string;
}): Promise<CloudSession> {
  const baseUrl = normalizeBaseUrl(input.baseUrl);
  const result = await request<{ token: string; user: CloudUser; class: CloudClass }>(
    baseUrl,
    '/api/auth/login',
    { method: 'POST', body: { email: input.email, password: input.password } },
  );
  return { baseUrl, token: result.token, user: result.user, classroom: result.class };
}

export async function joinCloudClass(session: CloudSession, joinCode: string): Promise<CloudClass> {
  const result = await request<{ class: CloudClass }>(
    session.baseUrl,
    '/api/classes/join',
    { method: 'POST', token: session.token, body: { joinCode } },
  );
  return result.class;
}

export async function fetchWorkspace(session: CloudSession): Promise<CloudWorkspace> {
  return request<CloudWorkspace>(
    session.baseUrl,
    `/api/classes/${session.classroom.id}/workspace`,
    { token: session.token },
  );
}

export async function putWorkspace(
  session: CloudSession,
  data: AppData,
  version: number,
): Promise<{ data: AppData; version: number }> {
  return request<{ data: AppData; version: number }>(
    session.baseUrl,
    `/api/classes/${session.classroom.id}/workspace`,
    { method: 'PUT', token: session.token, body: { data, version } },
  );
}

export async function executeOnServer(
  session: CloudSession,
  input: { language: 'python' | 'c' | 'cpp'; code: string; stdin?: string },
): Promise<ExecuteResult> {
  return request<ExecuteResult>(session.baseUrl, '/api/execute', {
    method: 'POST',
    token: session.token,
    body: input,
  });
}

export async function chatOnServer(
  session: CloudSession,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): Promise<{ content: string; model: string }> {
  return request<{ content: string; model: string }>(session.baseUrl, '/api/ai/chat', {
    method: 'POST',
    token: session.token,
    body: { messages },
  });
}
