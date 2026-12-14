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
    if (typeof window !== 'undefined') {
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
      return `${window.location.origin}${basePath}`;
    }
    return '';
  }
  return trimmed;
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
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

export async function listCloudClasses(session: CloudSession): Promise<CloudClass[]> {
  const result = await request<{ classes: CloudClass[] }>(session.baseUrl, '/api/classes', {
    token: session.token,
  });
  return result.classes;
}

export async function createCloudClass(session: CloudSession, name: string): Promise<CloudClass> {
  const result = await request<{ class: CloudClass }>(session.baseUrl, '/api/classes', {
    method: 'POST',
    token: session.token,
    body: { name },
  });
  return result.class;
}

export async function joinCloudClass(session: CloudSession, joinCode: string): Promise<CloudClass> {
  const result = await request<{ class: CloudClass }>(
    session.baseUrl,
    '/api/classes/join',
    { method: 'POST', token: session.token, body: { joinCode } },
  );
  return result.class;
}

export async function changeCloudPassword(
  session: CloudSession,
  currentPassword: string,
  newPassword: string,
): Promise<string> {
  const result = await request<{ token: string }>(session.baseUrl, '/api/auth/password', {
    method: 'PUT',
    token: session.token,
    body: { currentPassword, newPassword },
  });
  return result.token;
}

export async function logoutAllCloudSessions(
  session: CloudSession,
  password: string,
): Promise<void> {
  await request<{ ok: boolean }>(session.baseUrl, '/api/auth/logout-all', {
    method: 'POST',
    token: session.token,
    body: { password },
  });
}

export async function deleteCloudAccount(
  session: CloudSession,
  password: string,
): Promise<void> {
  await request<{ ok: boolean }>(session.baseUrl, '/api/auth/account', {
    method: 'DELETE',
    token: session.token,
    body: { password },
  });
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

export interface ServerGradeResult {
  passed: boolean;
  score: number;
  outcomes: Array<{
    testId: string;
    name: string;
    passed: boolean;
    expected: string[];
    actual: string[];
    message: string;
  }>;
  mode: 'server';
  language: string;
  gradedAt: string;
}

export async function gradeAssignmentOnServer(
  session: CloudSession,
  assignmentId: string,
  code: string,
): Promise<ServerGradeResult> {
  return request<ServerGradeResult>(
    session.baseUrl,
    `/api/classes/${encodeURIComponent(session.classroom.id)}/assignments/${encodeURIComponent(assignmentId)}/grade`,
    { method: 'POST', token: session.token, body: { code } },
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

export interface WorkspaceStreamHandlers {
  onWorkspace: (version: number) => void;
  onRefresh: () => void;
  onError?: (message: string) => void;
}

/**
 * Long-lived class event stream. Uses fetch (not EventSource) so the bearer
 * token stays in the Authorization header; reconnects with backoff.
 */
export function openWorkspaceStream(
  session: CloudSession,
  handlers: WorkspaceStreamHandlers,
): () => void {
  const controller = new AbortController();
  let stopped = false;
  let attempt = 0;

  const connect = async (): Promise<void> => {
    while (!stopped) {
      try {
        const response = await fetch(
          `${session.baseUrl}/api/classes/${session.classroom.id}/events`,
          {
            headers: { Authorization: `Bearer ${session.token}` },
            signal: controller.signal,
          },
        );
        if (response.status === 401 || response.status === 403) {
          handlers.onError?.('Your classroom session expired. Sign in again.');
          return;
        }
        if (!response.ok || !response.body) throw new Error(`Event stream returned ${response.status}.`);
        attempt = 0;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf('\n\n');
          while (boundary >= 0) {
            const block = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            boundary = buffer.indexOf('\n\n');
            let event = 'message';
            const data: string[] = [];
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) data.push(line.slice(5).trim());
            }
            if (event === 'workspace') {
              try {
                const payload = JSON.parse(data.join('\n')) as { version?: number };
                if (typeof payload.version === 'number') handlers.onWorkspace(payload.version);
              } catch {
                // ignore malformed frames
              }
            } else if (event === 'refresh') {
              handlers.onRefresh();
            }
          }
        }
      } catch (error) {
        if (stopped) return;
        attempt += 1;
        handlers.onError?.(
          error instanceof Error ? error.message : 'Live classroom connection lost.',
        );
      }
      if (stopped) return;
      const delay = Math.min(10_000, 1200 * 2 ** Math.min(attempt, 4));
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  };

  void connect();
  return () => {
    stopped = true;
    controller.abort();
  };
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






