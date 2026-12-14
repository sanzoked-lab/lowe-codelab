'use client';

import { useSyncExternalStore } from 'react';
import type { AppData } from '@/lib/data/types';
import { actions, getAppData } from '@/lib/data/store';
import {
  CloudError,
  changeCloudPassword,
  createCloudClass as createClassRequest,
  deleteCloudAccount,
  fetchWorkspace,
  joinCloudClass as joinClassRequest,
  listCloudClasses,
  loginCloud,
  logoutAllCloudSessions,
  openWorkspaceStream,
  putWorkspace,
  registerCloud,
  type CloudClass,
  type CloudSession,
} from '@/lib/cloud/client';

const STORAGE_KEY = 'lowe-codelab:cloud:v1';

export type CloudStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface CloudState {
  status: CloudStatus;
  session: CloudSession | null;
  version: number;
  lastSyncedJson: string;
  lastSyncedAt: string | null;
  error: string | null;
  useServerAI: boolean;
  classes: CloudClass[];
  syncing: boolean;
}

const initial: CloudState = {
  status: 'disconnected',
  session: null,
  version: 0,
  lastSyncedJson: '',
  lastSyncedAt: null,
  error: null,
  useServerAI: true,
  classes: [],
  syncing: false,
};

let state: CloudState = initial;
const listeners = new Set<() => void>();
let hydrated = false;
let stopStream: (() => void) | null = null;

function emit(): void {
  listeners.forEach((listener) => listener());
}

function set(patch: Partial<CloudState>): void {
  state = { ...state, ...patch };
  emit();
}

function persistSession(session: CloudSession | null, useServerAI: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ session, useServerAI }));
  } catch {
    // Storage may be unavailable; the session still works in memory.
  }
}

export function prepareWorkspace(data: AppData, session: CloudSession, forTransport = false): AppData {
  const next = structuredClone(data);
  next.version = 1;
  // Never upload a teacher's provider key. Local devices keep their own key.
  if (forTransport) {
    next.ai = { remote: null };
  } else {
    const localAI = getAppData().ai;
    if (localAI?.remote) next.ai = localAI;
  }
  next.role = session.user.role;
  const existing = next.students.find(
    (student) => student.id === session.user.id || student.email === session.user.email,
  );
  if (!existing) {
    next.students = [
      ...next.students,
      {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        avatarColor: 'blue',
        xp: 0,
        streak: 0,
        joinedAt: new Date().toISOString(),
        lastActive: new Date().toISOString(),
      },
    ];
  }
  if (session.user.role === 'student') {
    next.currentStudentId = session.user.id;
  } else if (!next.students.some((student) => student.id === next.currentStudentId)) {
    next.currentStudentId = next.students[0]?.id ?? next.currentStudentId;
  }
  return next;
}

function prepareFreshClass(data: AppData, session: CloudSession): AppData {
  const next = prepareWorkspace(data, session);
  next.students = [];
  next.progress = [];
  next.submissions = [];
  next.activity = [];
  next.currentStudentId = '';
  next.role = 'teacher';
  next.classroom = {
    ...next.classroom,
    id: session.classroom.id,
    name: session.classroom.name,
    joinCode: session.classroom.joinCode,
    teacherId: session.user.id,
  };
  return next;
}

function startLiveStream(session: CloudSession): void {
  stopStream?.();
  stopStream = openWorkspaceStream(session, {
    onWorkspace: (version) => {
      if (version > state.version) void pullCloud();
    },
    onRefresh: () => {
      void pullCloud();
    },
    onError: (message) => {
      set({ error: message });
    },
  });
}

async function activate(session: CloudSession, useServerAI = state.useServerAI): Promise<void> {
  stopStream?.();
  set({ status: 'connecting', session, error: null });
  try {
    const [workspace, classes] = await Promise.all([
      fetchWorkspace(session),
      listCloudClasses(session).catch(() => []),
    ]);
    if (workspace.data) {
      const prepared = prepareWorkspace(workspace.data, session);
      actions.replaceData(prepared);
      set({
        status: 'connected',
        version: workspace.version,
        lastSyncedJson: JSON.stringify(prepareWorkspace(prepared, session, true)),
        lastSyncedAt: new Date().toISOString(),
        session,
        classes,
        error: null,
      });
    } else if (session.user.role === 'teacher') {
      const prepared = prepareFreshClass(getAppData(), session);
      const transport = prepareWorkspace(prepared, session, true);
      const saved = await putWorkspace(session, transport, 0);
      actions.replaceData(prepared);
      set({
        status: 'connected',
        version: saved.version,
        lastSyncedJson: JSON.stringify(transport),
        lastSyncedAt: new Date().toISOString(),
        session,
        classes,
        error: null,
      });
    } else {
      throw new CloudError(
        409,
        'Your teacher has not opened this classroom yet. Ask them to sign in once.',
        'workspace_missing',
      );
    }
    startLiveStream(session);
    persistSession(session, useServerAI);
  } catch (error) {
    set({
      status: 'error',
      error: error instanceof Error ? error.message : 'Could not connect to the classroom server.',
    });
    if (error instanceof CloudError && (error.status === 401 || error.status === 403)) {
      persistSession(null, useServerAI);
    }
  }
}

function applyRemote(data: AppData, session: CloudSession, version: number): void {
  const prepared = prepareWorkspace(data, session);
  actions.replaceData(prepared);
  set({
    version,
    lastSyncedJson: JSON.stringify(prepareWorkspace(prepared, session, true)),
    lastSyncedAt: new Date().toISOString(),
    status: 'connected',
    error: null,
  });
}

export function hydrateCloud(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { session?: CloudSession; useServerAI?: boolean };
    if (!parsed.session || !parsed.session.token || !parsed.session.baseUrl) return;
    set({
      session: parsed.session,
      status: 'connecting',
      useServerAI: parsed.useServerAI ?? true,
    });
    void activate(parsed.session, parsed.useServerAI ?? true);
  } catch {
    set({ status: 'disconnected', error: null });
  }
}

export async function connectCloud(input: {
  mode: 'login' | 'register';
  baseUrl: string;
  email: string;
  password: string;
  name?: string;
  role?: 'teacher' | 'student';
  className?: string;
  joinCode?: string;
}): Promise<void> {
  set({ status: 'connecting', error: null });
  try {
    const session =
      input.mode === 'login'
        ? await loginCloud({ baseUrl: input.baseUrl, email: input.email, password: input.password })
        : await registerCloud({
            baseUrl: input.baseUrl,
            email: input.email,
            password: input.password,
            name: input.name ?? input.email.split('@')[0],
            role: input.role ?? 'teacher',
            className: input.className,
            joinCode: input.joinCode,
          });
    persistSession(session, state.useServerAI);
    await activate(session);
  } catch (error) {
    set({
      status: 'error',
      error: error instanceof Error ? error.message : 'Could not sign in.',
    });
    throw error;
  }
}

export async function switchCloudClass(classroom: CloudClass): Promise<void> {
  const session = state.session;
  if (!session) throw new Error('Connect to a classroom server first.');
  if (classroom.id === session.classroom.id) return;
  await activate({ ...session, classroom });
  if (state.status !== 'connected') throw new Error(state.error ?? 'Could not open that class.');
}

export async function createClassAndSwitch(name: string): Promise<void> {
  const session = state.session;
  if (!session) throw new Error('Connect to a classroom server first.');
  const classroom = await createClassRequest(session, name);
  await activate({ ...session, classroom });
  if (state.status !== 'connected') throw new Error(state.error ?? 'Class created, but it could not be opened.');
}

export async function joinClassAndSwitch(joinCode: string): Promise<void> {
  const session = state.session;
  if (!session) throw new Error('Connect to a classroom server first.');
  const classroom = await joinClassRequest(session, joinCode);
  await activate({ ...session, classroom });
  if (state.status !== 'connected') throw new Error(state.error ?? 'Could not join that class.');
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const session = state.session;
  if (!session) throw new Error('Connect to a classroom server first.');
  const token = await changeCloudPassword(session, currentPassword, newPassword);
  const next = { ...session, token };
  persistSession(next, state.useServerAI);
  set({ session: next });
  startLiveStream(next);
}

export async function logoutEverywhere(password: string): Promise<void> {
  const session = state.session;
  if (!session) throw new Error('Connect to a classroom server first.');
  await logoutAllCloudSessions(session, password);
  disconnectCloud();
}

export async function deleteAccount(password: string): Promise<void> {
  const session = state.session;
  if (!session) throw new Error('Connect to a classroom server first.');
  await deleteCloudAccount(session, password);
  disconnectCloud();
}

export function disconnectCloud(): void {
  stopStream?.();
  stopStream = null;
  const useServerAI = state.useServerAI;
  state = { ...initial, useServerAI };
  persistSession(null, useServerAI);
  emit();
}

export function setUseServerAI(enabled: boolean): void {
  set({ useServerAI: enabled });
  persistSession(state.session, enabled);
}

export async function pullCloud(): Promise<void> {
  const session = state.session;
  if (!session || state.status !== 'connected') return;
  try {
    const [workspace, classes] = await Promise.all([
      fetchWorkspace(session),
      listCloudClasses(session).catch(() => []),
    ]);
    if (workspace.data && workspace.version > state.version) {
      applyRemote(workspace.data, session, workspace.version);
    }
  } catch (error) {
    set({ error: error instanceof Error ? error.message : 'Could not refresh the classroom.' });
  }
}

export async function pushCloud(): Promise<void> {
  const session = state.session;
  if (!session || state.status !== 'connected' || state.syncing) return;
  const data = getAppData();
  const prepared = prepareWorkspace(data, session, true);
  const json = JSON.stringify(prepared);
  if (json === state.lastSyncedJson) return;

  set({ syncing: true });
  try {
    const saved = await putWorkspace(session, prepared, state.version);
    set({
      version: saved.version,
      lastSyncedJson: json,
      lastSyncedAt: new Date().toISOString(),
      syncing: false,
      error: null,
    });
  } catch (error) {
    if (error instanceof CloudError && error.status === 409) {
      try {
        const [workspace, classes] = await Promise.all([
      fetchWorkspace(session),
      listCloudClasses(session).catch(() => []),
    ]);
        if (workspace.data) {
          applyRemote(workspace.data, session, workspace.version);
          set({ syncing: false, error: 'The classroom changed elsewhere — refreshed with the latest version.' });
          return;
        }
      } catch {
        // fall through
      }
    }
    set({
      syncing: false,
      error: error instanceof Error ? error.message : 'Could not save to the classroom server.',
    });
  }
}

export async function syncCloud(): Promise<void> {
  await pullCloud();
  await pushCloud();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCloud(): CloudState {
  return useSyncExternalStore(subscribe, () => state, () => initial);
}

export function getCloudState(): CloudState {
  return state;
}







