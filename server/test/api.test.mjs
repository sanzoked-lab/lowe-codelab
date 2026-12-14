import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createApp } from '../app.mjs';

let app;
let server;
let base;
let aiServer;
let aiBase;
let dataDir;
let staticDir;
let api;

const hasPython = (() => {
  const command = process.platform === 'win32' ? 'python' : 'python3';
  try {
    return spawnSync(command, ['--version'], { encoding: 'utf8' }).status === 0;
  } catch {
    return false;
  }
})();

before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'lowe-server-'));
  staticDir = join(dataDir, 'static');
  mkdirSync(staticDir, { recursive: true });
  writeFileSync(join(staticDir, 'index.html'), '<!doctype html><title>Lowe</title><div id="app"></div>');

  aiServer = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const payload = JSON.parse(body || '{}');
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          model: payload.model ?? 'test-model',
          choices: [{ message: { role: 'assistant', content: 'Proxied answer.' } }],
        }),
      );
    });
  });
  await new Promise((resolve) => aiServer.listen(0, '127.0.0.1', resolve));
  aiBase = `http://127.0.0.1:${aiServer.address().port}/v1`;

  app = createApp({
    dataDir,
    staticDir,
    authSecret: 'test-secret-not-for-production',
    aiBaseUrl: aiBase,
    aiModel: 'test-model',
    executor: 'local',
    corsOrigins: '*',
    serveStatic: true,
  });
  server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  api = async (path, options = {}) => {
    const response = await fetch(`${base}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers ?? {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const payload = await response.json().catch(() => null);
    return { status: response.status, payload, response };
  };
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (aiServer) await new Promise((resolve) => aiServer.close(resolve));
  app?.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test('health reports the runtime configuration', async () => {
  const { status, payload } = await api('/api/health');
  assert.equal(status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.ai.model, 'test-model');
  assert.equal(payload.executor, 'local');
  assert.equal(payload.users, 0);
});

test('teacher registration creates a class and a join code', async () => {
  const { status, payload } = await api('/api/auth/register', {
    method: 'POST',
    body: {
      email: 'teacher@example.com',
      password: 'correct horse battery',
      name: 'Teacher Lowe',
      role: 'teacher',
      className: 'CS Foundations',
    },
  });
  assert.equal(status, 201);
  assert.ok(payload.token);
  assert.equal(payload.user.role, 'teacher');
  assert.equal(payload.class.role, 'teacher');
  assert.equal(payload.class.name, 'CS Foundations');
  assert.match(payload.class.joinCode, /^[A-Z2-9]{6}$/);
});

test('duplicate emails and wrong passwords are rejected', async () => {
  const duplicate = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery', name: 'Other', role: 'teacher' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.payload.code, 'email_taken');

  const wrong = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'wrong password' },
  });
  assert.equal(wrong.status, 401);
});

test('teachers can create and list multiple classes', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const token = login.payload.token;
  const created = await api('/api/classes', {
    method: 'POST',
    token,
    body: { name: 'Algorithms · Grade 11' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.payload.class.name, 'Algorithms · Grade 11');
  assert.match(created.payload.class.joinCode, /^[A-Z2-9]{6}$/);

  const list = await api('/api/classes', { token });
  assert.equal(list.status, 200);
  assert.ok(list.payload.classes.length >= 2);
  assert.ok(list.payload.classes.some((entry) => entry.name === 'Algorithms · Grade 11'));
});

test('protected routes require a valid token', async () => {
  const missing = await api('/api/me');
  assert.equal(missing.status, 401);
  const bad = await api('/api/me', { token: 'not-a-token' });
  assert.equal(bad.status, 401);
});

test('students join by code, workspace merges progress and cannot overwrite lessons', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  assert.equal(login.status, 200);
  const teacherToken = login.payload.token;
  const classId = login.payload.class.id;
  const joinCode = login.payload.class.joinCode;

  const badCode = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'student@example.com', password: 'student password', name: 'Amina', role: 'student', joinCode: 'WRONG1' },
  });
  assert.equal(badCode.status, 404);

  const student = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'student@example.com', password: 'student password', name: 'Amina', role: 'student', joinCode },
  });
  assert.equal(student.status, 201);
  assert.equal(student.payload.class.role, 'student');
  const studentToken = student.payload.token;
  const studentId = student.payload.user.id;

  const joinedAgain = await api('/api/classes/join', {
    method: 'POST',
    token: studentToken,
    body: { joinCode },
  });
  assert.equal(joinedAgain.status, 200);

  const empty = await api(`/api/classes/${classId}/workspace`, { token: teacherToken });
  assert.equal(empty.status, 200);
  assert.equal(empty.payload.data, null);

  const workspace = {
    version: 1,
    role: 'teacher',
    teacher: { id: 'teacher-1', name: 'Teacher Lowe', email: 'teacher@example.com' },
    currentStudentId: 'student-1',
    classroom: { id: 'class-1', name: 'CS Foundations', joinCode, teacherId: 'teacher-1' },
    students: [],
    lessons: [{ id: 'lesson-1', title: 'Pseudocode', blocks: [] }],
    assignments: [],
    submissions: [],
    progress: [],
    activity: [],
    ai: { remote: { baseUrl: 'https://api.openai.com/v1', model: 'secret-model', apiKey: 'sk-should-never-sync' } },
    workspace: { language: 'pseudocode', target: 'python', drafts: {}, inputs: '' },
  };

  const uploaded = await api(`/api/classes/${classId}/workspace`, {
    method: 'PUT',
    token: teacherToken,
    body: { data: workspace, version: 0 },
  });
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.payload.version, 1);
  assert.equal(uploaded.payload.data.ai.remote, null);

  const conflict = await api(`/api/classes/${classId}/workspace`, {
    method: 'PUT',
    token: teacherToken,
    body: { data: workspace, version: 0 },
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.payload.code, 'version_conflict');

  const studentView = await api(`/api/classes/${classId}/workspace`, { token: studentToken });
  assert.equal(studentView.status, 200);
  assert.equal(studentView.payload.data.currentStudentId, studentId);
  assert.ok(studentView.payload.data.students.some((entry) => entry.id === studentId));
  assert.ok(studentView.payload.data.lessons.some((entry) => entry.id === 'lesson-1'));
  assert.equal(studentView.payload.data.ai.remote, null);

  const studentData = {
    ...studentView.payload.data,
    lessons: [{ id: 'hacked', title: 'Overwrite attempt', blocks: [] }],
    progress: [{ studentId, lessonId: 'lesson-1', completedBlockIds: ['b1'], percent: 100, status: 'completed' }],
    submissions: [{ id: 'sub-1', studentId, assignmentId: 'a1', score: 100, passed: true }],
    activity: [{ id: 'act-1', studentId, type: 'lesson_completed', message: 'Done', at: new Date().toISOString(), xp: 120 }],
    students: [{ id: studentId, name: 'Amina', email: 'student@example.com', xp: 120, streak: 1 }],
  };
  const studentSave = await api(`/api/classes/${classId}/workspace`, {
    method: 'PUT',
    token: studentToken,
    body: { data: studentData, version: 0 },
  });
  assert.equal(studentSave.status, 200);

  const teacherView = await api(`/api/classes/${classId}/workspace`, { token: teacherToken });
  assert.equal(teacherView.status, 200);
  assert.ok(teacherView.payload.data.lessons.some((entry) => entry.id === 'lesson-1'));
  assert.ok(!teacherView.payload.data.lessons.some((entry) => entry.id === 'hacked'));
  assert.ok(teacherView.payload.data.progress.some((entry) => entry.studentId === studentId));
  assert.equal(teacherView.payload.data.students.find((entry) => entry.id === studentId)?.xp, 120);
  assert.equal(teacherView.payload.data.ai.remote, null);

  const members = await api(`/api/classes/${classId}/members`, { token: teacherToken });
  assert.equal(members.status, 200);
  assert.equal(members.payload.members.length, 2);
  assert.equal(members.payload.members.find((entry) => entry.id === studentId)?.role, 'student');

  const studentMembers = await api(`/api/classes/${classId}/members`, { token: studentToken });
  assert.equal(studentMembers.status, 403);

  const otherTeacher = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'other@example.com', password: 'other password', name: 'Other Teacher', role: 'teacher' },
  });
  const forbidden = await api(`/api/classes/${classId}/workspace`, { token: otherTeacher.payload.token });
  assert.equal(forbidden.status, 403);
});

test('grades assignment pseudocode on the server', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const token = login.payload.token;
  const classId = login.payload.class.id;
  const joinCode = login.payload.class.joinCode;
  const current = await api(`/api/classes/${classId}/workspace`, { token });
  const data = {
    ...current.payload.data,
    assignments: [
      ...(current.payload.data.assignments ?? []),
      {
        id: 'grade-a1',
        title: 'Add two numbers',
        brief: 'Read two numbers and print the sum.',
        language: 'pseudocode',
        starterCode: 'START\nSTOP',
        tests: [
          { id: 'g1', name: '4 + 7', inputs: ['4', '7'], expectedOutput: ['11'] },
          { id: 'g2', name: '2 + 3', inputs: ['2', '3'], expectedOutput: ['5'] },
        ],
        dueAt: null,
        published: true,
        createdAt: new Date().toISOString(),
        authorId: current.payload.data.teacher?.id ?? 'teacher-1',
        lessonId: null,
        xp: 50,
      },
    ],
  };
  const saved = await api(`/api/classes/${classId}/workspace`, {
    method: 'PUT',
    token,
    body: { data, version: current.payload.version },
  });
  assert.equal(saved.status, 200);

  const stamp = Date.now();
  const student = await api('/api/auth/register', {
    method: 'POST',
    body: {
      email: `grade-${stamp}@example.com`,
      password: 'student grade password',
      name: 'Grade Student',
      role: 'student',
      joinCode,
    },
  });
  assert.equal(student.status, 201);
  const studentToken = student.payload.token;

  const correct = await api(`/api/classes/${classId}/assignments/grade-a1/grade`, {
    method: 'POST',
    token: studentToken,
    body: { code: 'START\nINPUT A\nINPUT B\nPRINT A + B\nSTOP' },
  });
  assert.equal(correct.status, 200);
  assert.equal(correct.payload.score, 100);
  assert.equal(correct.payload.passed, true);
  assert.equal(correct.payload.mode, 'server');

  const wrong = await api(`/api/classes/${classId}/assignments/grade-a1/grade`, {
    method: 'POST',
    token: studentToken,
    body: { code: 'START\nINPUT A\nINPUT B\nPRINT A - B\nSTOP' },
  });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.payload.passed, false);
  assert.equal(wrong.payload.score, 0);
  assert.equal(wrong.payload.outcomes[0].passed, false);
});

test('streams workspace changes to connected class members', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const token = login.payload.token;
  const classId = login.payload.class.id;
  const current = await api(`/api/classes/${classId}/workspace`, { token });
  assert.equal(current.status, 200);

  const controller = new AbortController();
  const stream = await fetch(`${base}/api/classes/${classId}/events`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  assert.equal(stream.status, 200);
  assert.match(stream.headers.get('content-type') ?? '', /text\/event-stream/);
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const readUntil = async (needle, timeoutMs = 5000) => {
    const deadline = Date.now() + timeoutMs;
    while (!buffer.includes(needle)) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`Timed out waiting for ${needle}. Received: ${buffer}`);
      const read = await Promise.race([
        reader.read(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('SSE read timeout')), remaining)),
      ]);
      if (read.done) break;
      buffer += decoder.decode(read.value, { stream: true });
    }
    return buffer;
  };
  await readUntil('event: ready');

  const saved = await api(`/api/classes/${classId}/workspace`, {
    method: 'PUT',
    token,
    body: { data: current.payload.data, version: current.payload.version },
  });
  assert.equal(saved.status, 200);

  const received = await readUntil('event: workspace');
  assert.match(received, new RegExp(`"version":${saved.payload.version}`));
  controller.abort();
  await new Promise((resolve) => setTimeout(resolve, 20));
});

test('password changes revoke old tokens and account deletion removes access', async () => {
  const registered = await api('/api/auth/register', {
    method: 'POST',
    body: {
      email: 'security@example.com',
      password: 'original security password',
      name: 'Security Teacher',
      role: 'teacher',
    },
  });
  assert.equal(registered.status, 201);
  const oldToken = registered.payload.token;

  const wrong = await api('/api/auth/password', {
    method: 'PUT',
    token: oldToken,
    body: { currentPassword: 'wrong password', newPassword: 'new security password' },
  });
  assert.equal(wrong.status, 401);

  const changed = await api('/api/auth/password', {
    method: 'PUT',
    token: oldToken,
    body: { currentPassword: 'original security password', newPassword: 'new security password' },
  });
  assert.equal(changed.status, 200);
  const newToken = changed.payload.token;
  assert.ok(newToken);

  const revoked = await api('/api/me', { token: oldToken });
  assert.equal(revoked.status, 401);
  const active = await api('/api/me', { token: newToken });
  assert.equal(active.status, 200);

  const badLogout = await api('/api/auth/logout-all', {
    method: 'POST',
    token: newToken,
    body: { password: 'wrong password' },
  });
  assert.equal(badLogout.status, 401);
  const logout = await api('/api/auth/logout-all', {
    method: 'POST',
    token: newToken,
    body: { password: 'new security password' },
  });
  assert.equal(logout.status, 200);
  const signedOut = await api('/api/me', { token: newToken });
  assert.equal(signedOut.status, 401);

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'security@example.com', password: 'new security password' },
  });
  assert.equal(login.status, 200);

  const deleted = await api('/api/auth/account', {
    method: 'DELETE',
    token: login.payload.token,
    body: { password: 'new security password' },
  });
  assert.equal(deleted.status, 200);
  const missing = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'security@example.com', password: 'new security password' },
  });
  assert.equal(missing.status, 401);
});

test('proxy AI chat through the configured provider', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const response = await api('/api/ai/chat', {
    method: 'POST',
    token: login.payload.token,
    body: { messages: [{ role: 'user', content: 'Explain loops.' }] },
  });
  assert.equal(response.status, 200);
  assert.equal(response.payload.content, 'Proxied answer.');
  assert.equal(response.payload.model, 'test-model');
});

test('executes Python in a bounded subprocess', { skip: !hasPython }, async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const result = await api('/api/execute', {
    method: 'POST',
    token: login.payload.token,
    body: { language: 'python', code: 'print(6 * 7)' },
  });
  assert.equal(result.status, 200);
  assert.equal(result.payload.ok, true);
  assert.equal(result.payload.stdout.trim(), '42');
  assert.equal(result.payload.mode, 'local');
});

const hasGcc = (() => {
  try {
    return spawnSync('gcc', ['--version'], { encoding: 'utf8' }).status === 0;
  } catch {
    return false;
  }
})();

test('compiles and runs C on the server', { skip: !hasGcc }, async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const result = await api('/api/execute', {
    method: 'POST',
    token: login.payload.token,
    body: { language: 'c', code: '#include <stdio.h>\nint main(void){ printf("%d\\n", 6*7); return 0; }' },
  });
  assert.equal(result.status, 200);
  assert.equal(result.payload.ok, true);
  assert.equal(result.payload.stdout.trim(), '42');
});

test('rejects oversized code and invalid execution languages', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'teacher@example.com', password: 'correct horse battery' },
  });
  const invalid = await api('/api/execute', {
    method: 'POST',
    token: login.payload.token,
    body: { language: 'ruby', code: 'puts 1' },
  });
  assert.equal(invalid.status, 400);
  const large = await api('/api/execute', {
    method: 'POST',
    token: login.payload.token,
    body: { language: 'python', code: '#' + 'x'.repeat(100 * 1024) },
  });
  assert.equal(large.status, 413);
});

test('serves static files with SPA fallback and handles CORS', async () => {
  const root = await fetch(`${base}/`);
  assert.equal(root.status, 200);
  assert.match(await root.text(), /Lowe/);

  const route = await fetch(`${base}/some/client/route`);
  assert.equal(route.status, 200);

  const missing = await fetch(`${base}/missing.js`);
  assert.equal(missing.status, 404);

  const options = await fetch(`${base}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.com' },
  });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
});







