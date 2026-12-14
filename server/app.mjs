import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { gradeProgram as gradeGrader, parse as parseGrader } from './generated/grader.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 2 * 1024 * 1024;
const MAX_WORKSPACE = 5 * 1024 * 1024;
const MAX_CODE = 100 * 1024;
const MAX_OUTPUT = 32 * 1024;
const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function text(res, status, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

function signToken(userId, secret, version = 0) {
  const payload = base64url(
    JSON.stringify({
      sub: userId,
      ver: version,
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    }),
  );
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token, secret) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || typeof decoded.sub !== 'string') return null;
    if (typeof decoded.exp !== 'number' || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

function verifyPassword(password, salt, expectedHash) {
  const actual = Buffer.from(scryptSync(password, salt, 64).toString('hex'), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function makeJoinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let index = 0; index < 6; index += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function isEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 200;
}

function normalizeEmail(value) {
  return String(value).trim().toLowerCase();
}

function str(value, min, max) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function createSecret(dataDir, provided) {
  if (provided) return provided;
  const file = join(dataDir, 'secret');
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    // Create below.
  }
  const secret = randomBytes(48).toString('hex');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

function workspaceStudent(user, existing) {
  return {
    ...(existing ?? {}),
    id: user.id,
    name: user.name,
    email: user.email,
    avatarColor: existing?.avatarColor ?? 'blue',
    xp: existing?.xp ?? 0,
    streak: existing?.streak ?? 0,
    joinedAt: existing?.joinedAt ?? new Date().toISOString(),
    lastActive: new Date().toISOString(),
  };
}

function ensureStudentInWorkspace(data, user) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  const students = Array.isArray(data.students) ? data.students : [];
  const index = students.findIndex((entry) => entry.id === user.id || entry.email === user.email);
  if (index >= 0) {
    return { data, changed: false };
  }
  return { data: { ...data, students: [...students, workspaceStudent(user)] }, changed: true };
}

function mergeStudentWorkspace(serverData, incoming, user) {
  const server = serverData && typeof serverData === 'object' ? structuredClone(serverData) : {};
  const source = incoming && typeof incoming === 'object' ? incoming : {};
  const uid = user.id;

  const serverStudents = Array.isArray(server.students) ? server.students : [];
  const incomingStudents = Array.isArray(source.students) ? source.students : [];
  const existing = serverStudents.find((entry) => entry.id === uid || entry.email === user.email);
  const incomingStudent = incomingStudents.find(
    (entry) => entry.id === uid || entry.email === user.email || entry.id === source.currentStudentId,
  );
  const card = {
    ...workspaceStudent(user, existing),
    ...(incomingStudent
      ? {
          xp: Number.isFinite(incomingStudent.xp) ? incomingStudent.xp : existing?.xp ?? 0,
          streak: Number.isFinite(incomingStudent.streak) ? incomingStudent.streak : existing?.streak ?? 0,
          avatarColor: typeof incomingStudent.avatarColor === 'string' ? incomingStudent.avatarColor : 'blue',
        }
      : {}),
  };
  const students = serverStudents.filter((entry) => entry.id !== uid && entry.email !== user.email);
  students.push(card);

  const belongsToStudent = (entry) =>
    entry && (entry.studentId === uid || entry.studentId === source.currentStudentId);

  const progress = [
    ...(Array.isArray(server.progress) ? server.progress.filter((entry) => !belongsToStudent(entry)) : []),
    ...(Array.isArray(source.progress) ? source.progress.filter(belongsToStudent) : []),
  ].map((entry) => ({ ...entry, studentId: uid }));

  const submissionMap = new Map();
  for (const entry of Array.isArray(server.submissions) ? server.submissions : []) {
    if (!belongsToStudent(entry)) submissionMap.set(entry.id, entry);
  }
  for (const entry of Array.isArray(source.submissions) ? source.submissions.filter(belongsToStudent) : []) {
    submissionMap.set(entry.id, { ...entry, studentId: uid });
  }

  const activity = [
    ...(Array.isArray(server.activity) ? server.activity.filter((entry) => !belongsToStudent(entry)) : []),
    ...(Array.isArray(source.activity) ? source.activity.filter(belongsToStudent) : []),
  ]
    .sort((left, right) => String(right.at ?? '').localeCompare(String(left.at ?? '')))
    .slice(0, 80);

  return {
    ...server,
    students,
    progress,
    submissions: [...submissionMap.values()],
    activity,
    currentStudentId: uid,
    role: 'student',
  };
}

function normalizeOutputLines(lines) {
  const normalized = lines.map((line) => line.replace(/\\s+$/, ''));
  while (normalized.length > 0 && normalized[normalized.length - 1] === '') normalized.pop();
  return normalized;
}

function sanitizeWorkspace(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  if (!data.ai || typeof data.ai !== 'object') return data;
  return { ...data, ai: { ...data.ai, remote: null } };
}

function truncate(value, max = MAX_OUTPUT) {
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n… output truncated at ${max} bytes`;
}

function mimeFor(extension) {
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.ico': 'image/x-icon',
      '.woff2': 'font/woff2',
      '.txt': 'text/plain; charset=utf-8',
      '.webmanifest': 'application/manifest+json',
      '.map': 'application/json; charset=utf-8',
    }[extension] ?? 'application/octet-stream'
  );
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

export function createApp(options = {}) {
  const dataDir = options.dataDir ?? process.env.DATA_DIR ?? join(HERE, 'data');
  mkdirSync(dataDir, { recursive: true });
  const dbPath = options.dbPath ?? join(dataDir, 'lowe.db');
  const secret = options.authSecret ?? createSecret(dataDir, process.env.AUTH_SECRET);
  const staticDir = options.staticDir ?? process.env.STATIC_DIR ?? join(HERE, '..', 'out');
  const serveStatic = options.serveStatic ?? process.env.SERVE_STATIC !== 'false';
  const aiBaseUrl = (options.aiBaseUrl ?? process.env.AI_BASE_URL ?? 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
  const aiModel = options.aiModel ?? process.env.AI_MODEL ?? 'qwen2.5:3b';
  const aiApiKey = options.aiApiKey ?? process.env.AI_API_KEY ?? '';
  const executor = options.executor ?? process.env.EXECUTOR ?? 'local';
  const pythonBin = options.pythonBin ?? process.env.PYTHON_BIN ?? (process.platform === 'win32' ? 'python' : 'python3');
  const corsOrigins = String(
    options.corsOrigins ?? process.env.CORS_ORIGINS ?? '*',
  )
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('teacher','student')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      token_version INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      join_code TEXT NOT NULL UNIQUE,
      teacher_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      class_id TEXT NOT NULL REFERENCES classes(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      role TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (class_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS workspaces (
      class_id TEXT PRIMARY KEY REFERENCES classes(id),
      data TEXT,
      version INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      class_id TEXT,
      actor_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
  `);
  const userColumns = db.prepare('PRAGMA table_info(users)').all().map((row) => row.name);
  if (!userColumns.includes('token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
  }

  const statements = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    insertUser: db.prepare(
      'INSERT INTO users (id,email,name,role,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?,?)',
    ),
    classByCode: db.prepare('SELECT * FROM classes WHERE join_code = ?'),
    classById: db.prepare('SELECT * FROM classes WHERE id = ?'),
    insertClass: db.prepare('INSERT INTO classes (id,name,join_code,teacher_id,created_at) VALUES (?,?,?,?,?)'),
    insertMembership: db.prepare(
      'INSERT OR REPLACE INTO memberships (class_id,user_id,role,joined_at) VALUES (?,?,?,?)',
    ),
    membership: db.prepare('SELECT * FROM memberships WHERE class_id = ? AND user_id = ?'),
    members: db.prepare(
      'SELECT u.id,u.name,u.email,m.role,m.joined_at FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.class_id=? ORDER BY m.joined_at',
    ),
    classesForUser: db.prepare(
      'SELECT c.*, m.role AS member_role FROM classes c JOIN memberships m ON m.class_id=c.id WHERE m.user_id=? ORDER BY c.created_at',
    ),
    workspace: db.prepare('SELECT * FROM workspaces WHERE class_id = ?'),
    upsertWorkspace: db.prepare(
      'INSERT INTO workspaces (class_id,data,version,updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO UPDATE SET data=excluded.data, version=excluded.version, updated_at=excluded.updated_at',
    ),
    countUsers: db.prepare('SELECT COUNT(*) AS count FROM users'),
    updatePassword: db.prepare(
      'UPDATE users SET password_hash=?, password_salt=?, token_version=token_version+1 WHERE id=?',
    ),
    revokeTokens: db.prepare('UPDATE users SET token_version=token_version+1 WHERE id=?'),
    classesOwned: db.prepare('SELECT id FROM classes WHERE teacher_id=?'),
    deleteWorkspace: db.prepare('DELETE FROM workspaces WHERE class_id=?'),
    deleteMembershipsForClass: db.prepare('DELETE FROM memberships WHERE class_id=?'),
    deleteClass: db.prepare('DELETE FROM classes WHERE id=?'),
    deleteMembershipsForUser: db.prepare('DELETE FROM memberships WHERE user_id=?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id=?'),
    insertAudit: db.prepare(
      'INSERT INTO audit_log (id,class_id,actor_id,action,detail,created_at) VALUES (?,?,?,?,?,?)',
    ),
    listAudit: db.prepare(
      'SELECT id,actor_id,action,detail,created_at FROM audit_log WHERE class_id=? ORDER BY created_at DESC LIMIT 100',
    ),
  };

  const rate = new Map();
  const eventStreams = new Map();
  function consumeRate(key, limit, windowMs) {
    const now = Date.now();
    const entry = rate.get(key);
    if (!entry || entry.reset <= now) {
      rate.set(key, { count: 1, reset: now + windowMs });
      return;
    }
    entry.count += 1;
    if (entry.count > limit) throw new HttpError(429, 'Too many requests. Try again shortly.', 'rate_limited');
  }

  function checkRate(userId, route, limit, windowMs) {
    consumeRate(`${userId}:${route}`, limit, windowMs);
  }
  function audit(classId, actorId, action, detail = '') {
    statements.insertAudit.run(randomUUID(), classId, actorId, action, detail, new Date().toISOString());
  }

  function broadcast(classId, payload) {
    const subscribers = eventStreams.get(classId);
    if (!subscribers) return;
    const frame = `event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const response of [...subscribers]) {
      try {
        response.write(frame);
      } catch {
        subscribers.delete(response);
      }
    }
    if (subscribers.size === 0) eventStreams.delete(classId);
  }
  function publicUser(row) {
    return { id: row.id, email: row.email, name: row.name, role: row.role };
  }

  function classSummary(row, role) {
    return { id: row.id, name: row.name, joinCode: row.join_code, role };
  }

  function currentClassForUser(userId) {
    const teacherClass = db
      .prepare("SELECT c.*, 'teacher' AS member_role FROM classes c WHERE c.teacher_id=? LIMIT 1")
      .get(userId);
    if (teacherClass) return teacherClass;
    return db
      .prepare(
        "SELECT c.*, m.role AS member_role FROM classes c JOIN memberships m ON m.class_id=c.id WHERE m.user_id=? ORDER BY m.joined_at LIMIT 1",
      )
      .get(userId);
  }

  function authenticate(req) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new HttpError(401, 'Authentication required.', 'unauthenticated');
    }
    const decoded = verifyToken(header.slice(7), secret);
    if (!decoded) throw new HttpError(401, 'Session expired or invalid.', 'invalid_token');
    const user = statements.userById.get(decoded.sub);
    if (!user) throw new HttpError(401, 'Account not found.', 'invalid_token');
    if ((user.token_version ?? 0) !== decoded.ver) {
      throw new HttpError(401, 'This session was signed out. Sign in again.', 'session_revoked');
    }
    return user;
  }

  function requireClass(user, classId) {
    const membership = statements.membership.get(classId, user.id);
    if (membership) return membership;
    const owned = statements.classById.get(classId);
    if (owned && owned.teacher_id === user.id) return { class_id: classId, user_id: user.id, role: 'teacher' };
    throw new HttpError(403, 'You do not have access to this classroom.', 'forbidden');
  }

  function saveWorkspace(classId, data, version) {
    statements.upsertWorkspace.run(classId, JSON.stringify(data), version, new Date().toISOString());
  }

  function loadWorkspace(classId) {
    const row = statements.workspace.get(classId);
    if (!row) return { data: null, version: 0 };
    let data = null;
    try {
      data = row.data ? JSON.parse(row.data) : null;
    } catch {
      data = null;
    }
    return { data, version: row.version };
  }

  function executeCode(language, code, stdin) {
    const started = Date.now();
    const directory = mkdtempSync(join(tmpdir(), 'lowe-exec-'));
    try {
      if (executor === 'docker') {
        return executeDocker(language, directory, stdin, started);
      }
      return executeLocal(language, directory, code, stdin, started);
    } finally {
      // executeLocal/Docker can be synchronous; cleanup is best effort after copy.
      try {
        rmSync(directory, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  function executeLocal(language, directory, code, stdin, started) {
    const isWindows = process.platform === 'win32';
    const extension = language === 'python' ? 'py' : language === 'c' ? 'c' : 'cpp';
    const source = join(directory, `main.${extension}`);
    writeFileSync(source, code, 'utf8');
    const env = {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      PYTHONIOENCODING: 'utf-8',
    };
    let compiled = true;
    let compileError = '';

    if (language !== 'python') {
      const binary = join(directory, isWindows ? 'program.exe' : 'program');
      const compiler = language === 'c' ? 'gcc' : 'g++';
      const args =
        language === 'c'
          ? ['-std=c11', '-O0', source, '-o', binary, '-lm']
          : ['-std=c++17', '-O0', source, '-o', binary];
      const compile = spawnSync(compiler, args, {
        cwd: directory,
        env,
        encoding: 'utf8',
        timeout: 20_000,
        maxBuffer: 1024 * 1024,
      });
      if (compile.status !== 0) {
        return {
          ok: false,
          compiled: false,
          stdout: truncate(compile.stdout ?? ''),
          stderr: truncate(compile.stderr || 'Compilation failed.'),
          exitCode: compile.status,
          timeMs: Date.now() - started,
          mode: 'local',
        };
      }
    }

    const command =
      language === 'python' ? pythonBin : join(directory, isWindows ? 'program.exe' : 'program');
    const args = language === 'python' ? [source] : [];
    const run = spawnSync(command, args, {
      cwd: directory,
      env,
      input: stdin,
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: MAX_OUTPUT * 4,
    });
    const timedOut = run.error && run.error.code === 'ETIMEDOUT';
    return {
      ok: !timedOut && run.status === 0,
      compiled,
      stdout: truncate(run.stdout ?? ''),
      stderr: truncate(timedOut ? 'Execution timed out after 5 seconds.' : run.stderr ?? ''),
      exitCode: run.status,
      timeMs: Date.now() - started,
      mode: 'local',
      compileError,
    };
  }

  function executeDocker(language, directory, stdin, started) {
    const image =
      language === 'python'
        ? process.env.DOCKER_PYTHON_IMAGE ?? 'python:3.12-alpine'
        : process.env.DOCKER_GCC_IMAGE ?? 'gcc:13';
    const volume = `${directory}:/work`;
    const runCommand =
      language === 'python'
        ? ['python', '/work/main.py']
        : language === 'c'
          ? ['sh', '-c', 'gcc -std=c11 -O0 /work/main.c -o /work/program -lm && /work/program']
          : ['sh', '-c', 'g++ -std=c++17 -O0 /work/main.cpp -o /work/program && /work/program'];
    const result = spawnSync(
      'docker',
      [
        'run',
        '--rm',
        '-i',
        '--network',
        'none',
        '--memory',
        '128m',
        '--cpus',
        '0.5',
        '-v',
        volume,
        '-w',
        '/work',
        image,
        ...runCommand,
      ],
      { input: stdin, encoding: 'utf8', timeout: 25_000, maxBuffer: MAX_OUTPUT * 4 },
    );
    if (result.error) {
      return {
        ok: false,
        compiled: false,
        stdout: '',
        stderr: `Docker executor unavailable: ${result.error.message}`,
        exitCode: null,
        timeMs: Date.now() - started,
        mode: 'docker',
      };
    }
    return {
      ok: result.status === 0,
      compiled: true,
      stdout: truncate(result.stdout ?? ''),
      stderr: truncate(result.stderr ?? ''),
      exitCode: result.status,
      timeMs: Date.now() - started,
      mode: 'docker',
    };
  }

  async function aiChat(messages, model) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await fetch(`${aiBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(aiApiKey ? { Authorization: `Bearer ${aiApiKey}` } : {}),
        },
        body: JSON.stringify({ model: model || aiModel, messages, temperature: 0.2 }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Provider returned ${response.status}`);
      const payload = await response.json();
      const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('Provider returned an empty response');
      return { content, model: payload.model ?? model ?? aiModel };
    } finally {
      clearTimeout(timer);
    }
  }

  async function serveStaticFile(req, res, pathname) {
    if (!serveStatic) return false;
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      throw new HttpError(400, 'Invalid path.');
    }
    const root = resolve(staticDir);
    let file = resolve(root, `.${decoded}`);
    if (file !== root && !file.startsWith(`${root}${sep}`)) throw new HttpError(403, 'Forbidden.');
    if (decoded.endsWith('/')) file = join(file, 'index.html');
    try {
      const data = await readFile(file);
      res.writeHead(200, {
        'Content-Type': mimeFor(extname(file).toLowerCase()),
        'Content-Length': data.length,
        'Cache-Control': extname(file) === '.html' ? 'no-store' : 'public, max-age=3600',
      });
      res.end(data);
      return true;
    } catch {
      if (extname(decoded)) return false;
      try {
        const data = await readFile(join(root, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': data.length });
        res.end(data);
        return true;
      } catch {
        return false;
      }
    }
  }

  async function route(req, res, url) {
    const { pathname } = url;
    const method = req.method ?? 'GET';

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/health' && method === 'GET') {
      json(res, 200, {
        ok: true,
        version: '1.0.0',
        ai: { configured: Boolean(aiBaseUrl), model: aiModel },
        executor,
        users: statements.countUsers.get().count,
      });
      return;
    }

    if (pathname === '/api/auth/register' && method === 'POST') {
      const ip = req.socket.remoteAddress ?? 'unknown';
      consumeRate(`register:${ip}`, 100, 60 * 60_000);
      const body = await readJson(req);
      const email = isEmail(body.email) ? normalizeEmail(body.email) : null;
      const name = str(body.name, 2, 60);
      const password = typeof body.password === 'string' ? body.password : '';
      const role = body.role === 'student' ? 'student' : body.role === 'teacher' ? 'teacher' : null;
      if (!email) throw new HttpError(400, 'A valid email is required.');
      if (!name) throw new HttpError(400, 'A name between 2 and 60 characters is required.');
      if (password.length < 8 || password.length > 200) {
        throw new HttpError(400, 'Password must be at least 8 characters.');
      }
      if (!role) throw new HttpError(400, 'Role must be teacher or student.');
      if (statements.userByEmail.get(email)) throw new HttpError(409, 'An account with that email already exists.', 'email_taken');

      let classRow = null;
      let joinCode = null;
      if (role === 'student') {
        const code = str(body.joinCode, 4, 12)?.toUpperCase();
        if (!code) throw new HttpError(400, 'A class join code is required for students.');
        classRow = statements.classByCode.get(code);
        if (!classRow) throw new HttpError(404, 'No class matches that join code.', 'class_not_found');
        joinCode = classRow.join_code;
      }

      const userId = randomUUID();
      const createdAt = new Date().toISOString();
      const { salt, hash } = hashPassword(password);
      db.exec('BEGIN IMMEDIATE');
      try {
        statements.insertUser.run(userId, email, name, role, hash, salt, createdAt);
        if (role === 'teacher') {
          let code = makeJoinCode();
          while (statements.classByCode.get(code)) code = makeJoinCode();
          const classId = randomUUID();
          statements.insertClass.run(
            classId,
            str(body.className, 2, 80) ?? `${name}'s classroom`,
            code,
            userId,
            createdAt,
          );
          statements.insertMembership.run(classId, userId, 'teacher', createdAt);
          classRow = statements.classById.get(classId);
          joinCode = code;
        } else {
          statements.insertMembership.run(classRow.id, userId, 'student', createdAt);
          const workspace = loadWorkspace(classRow.id);
          if (workspace.data) {
            const ensured = ensureStudentInWorkspace(workspace.data, {
              id: userId,
              name,
              email,
            });
            if (ensured.changed) saveWorkspace(classRow.id, ensured.data, workspace.version + 1);
          }
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }

      if (role === 'student') broadcast(classRow.id, { type: 'refresh', reason: 'member_joined' });
      const token = signToken(userId, secret, 0);
      json(res, 201, {
        token,
        user: { id: userId, email, name, role },
        class: classSummary(classRow, role),
      });
      return;
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const ip = req.socket.remoteAddress ?? 'unknown';
      const body = await readJson(req);
      const email = isEmail(body.email) ? normalizeEmail(body.email) : null;
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !password) throw new HttpError(400, 'Email and password are required.');
      consumeRate(`login:${email}:${ip}`, 20, 5 * 60_000);
      const user = statements.userByEmail.get(email);
      if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
        throw new HttpError(401, 'Email or password is incorrect.', 'invalid_credentials');
      }
      const classRow = currentClassForUser(user.id);
      if (!classRow) throw new HttpError(409, 'This account is not attached to a classroom.', 'no_class');
      const role = classRow.member_role ?? (classRow.teacher_id === user.id ? 'teacher' : 'student');
      json(res, 200, {
        token: signToken(user.id, secret, user.token_version ?? 0),
        user: publicUser(user),
        class: classSummary(classRow, role),
      });
      return;
    }

    if (method === 'GET' && !pathname.startsWith('/api/')) {
      if (await serveStaticFile(req, res, pathname)) return;
      throw new HttpError(404, 'Not found.');
    }

    const user = authenticate(req);

    if (pathname === '/api/me' && method === 'GET') {
      const classes = statements.classesForUser.all(user.id).map((row) => classSummary(row, row.member_role));
      json(res, 200, { user: publicUser(user), classes });
      return;
    }

    if (pathname === '/api/auth/password' && method === 'PUT') {
      const body = await readJson(req);
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (!verifyPassword(currentPassword, user.password_salt, user.password_hash)) {
        throw new HttpError(401, 'Current password is incorrect.', 'invalid_credentials');
      }
      if (newPassword.length < 8 || newPassword.length > 200) {
        throw new HttpError(400, 'New password must be at least 8 characters.');
      }
      const { salt, hash } = hashPassword(newPassword);
      statements.updatePassword.run(hash, salt, user.id);
      const token = signToken(user.id, secret, (user.token_version ?? 0) + 1);
      json(res, 200, { token });
      return;
    }

    if (pathname === '/api/auth/logout-all' && method === 'POST') {
      const body = await readJson(req);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!verifyPassword(password, user.password_salt, user.password_hash)) {
        throw new HttpError(401, 'Password is incorrect.', 'invalid_credentials');
      }
      statements.revokeTokens.run(user.id);
      json(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/auth/account' && method === 'DELETE') {
      const body = await readJson(req);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!verifyPassword(password, user.password_salt, user.password_hash)) {
        throw new HttpError(401, 'Password is incorrect.', 'invalid_credentials');
      }
      const owned = statements.classesOwned.all(user.id);
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const row of owned) {
          statements.deleteWorkspace.run(row.id);
          statements.deleteMembershipsForClass.run(row.id);
          statements.deleteClass.run(row.id);
        }
        statements.deleteMembershipsForUser.run(user.id);
        statements.deleteUser.run(user.id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      json(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/classes' && method === 'GET') {
      const classes = statements.classesForUser.all(user.id).map((row) => classSummary(row, row.member_role));
      json(res, 200, { classes });
      return;
    }

    if (pathname === '/api/classes' && method === 'POST') {
      if (user.role !== 'teacher') {
        throw new HttpError(403, 'Only teacher accounts can create a class.', 'teacher_required');
      }
      const body = await readJson(req);
      const name = str(body.name, 2, 80);
      if (!name) throw new HttpError(400, 'A class name between 2 and 80 characters is required.');
      let code = makeJoinCode();
      while (statements.classByCode.get(code)) code = makeJoinCode();
      const classId = randomUUID();
      const now = new Date().toISOString();
      statements.insertClass.run(classId, name, code, user.id, now);
      statements.insertMembership.run(classId, user.id, 'teacher', now);
      const row = statements.classById.get(classId);
      json(res, 201, { class: classSummary(row, 'teacher') });
      return;
    }

    if (pathname === '/api/classes/join' && method === 'POST') {
      const body = await readJson(req);
      const code = str(body.joinCode, 4, 12)?.toUpperCase();
      if (!code) throw new HttpError(400, 'A join code is required.');
      const classRow = statements.classByCode.get(code);
      if (!classRow) throw new HttpError(404, 'No class matches that join code.', 'class_not_found');
      statements.insertMembership.run(classRow.id, user.id, 'student', new Date().toISOString());
      audit(classRow.id, user.id, 'class.join', code);
      const workspace = loadWorkspace(classRow.id);
      if (workspace.data) {
        const ensured = ensureStudentInWorkspace(workspace.data, user);
        if (ensured.changed) {
          saveWorkspace(classRow.id, ensured.data, workspace.version + 1);
          broadcast(classRow.id, { type: 'workspace', version: workspace.version + 1, reason: 'member_joined' });
        }
      }
      broadcast(classRow.id, { type: 'refresh', reason: 'member_joined' });
      json(res, 200, { class: classSummary(classRow, 'student') });
      return;
    }

    const eventsMatch = pathname.match(/^\/api\/classes\/([^/]+)\/events$/);
    if (eventsMatch && method === 'GET') {
      const classId = eventsMatch[1];
      requireClass(user, classId);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 3000\n\n');
      res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, classId })}\n\n`);
      const subscribers = eventStreams.get(classId) ?? new Set();
      subscribers.add(res);
      eventStreams.set(classId, subscribers);
      const heartbeat = setInterval(() => {
        try {
          res.write(': keep-alive\n\n');
        } catch {
          subscribers.delete(res);
        }
      }, 25_000);
      heartbeat.unref?.();
      const cleanup = () => {
        clearInterval(heartbeat);
        subscribers.delete(res);
        if (subscribers.size === 0) eventStreams.delete(classId);
      };
      req.on('close', cleanup);
      res.on('close', cleanup);
      res.on('error', cleanup);
      return;
    }

    const auditMatch = pathname.match(/^\/api\/classes\/([^/]+)\/audit$/);
    if (auditMatch && method === 'GET') {
      const classId = auditMatch[1];
      const membership = requireClass(user, classId);
      if (membership.role !== 'teacher') throw new HttpError(403, 'Only the teacher can view the audit log.');
      const entries = statements.listAudit.all(classId).map((row) => ({
        id: row.id,
        actorId: row.actor_id,
        action: row.action,
        detail: row.detail,
        createdAt: row.created_at,
      }));
      json(res, 200, { entries });
      return;
    }

    const membersMatch = pathname.match(/^\/api\/classes\/([^/]+)\/members$/);
    if (membersMatch && method === 'GET') {
      const classId = membersMatch[1];
      const membership = requireClass(user, classId);
      if (membership.role !== 'teacher') throw new HttpError(403, 'Only the teacher can view members.');
      const members = statements.members.all(classId).map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        joinedAt: row.joined_at,
      }));
      json(res, 200, { members });
      return;
    }

    const workspaceMatch = pathname.match(/^\/api\/classes\/([^/]+)\/workspace$/);
    if (workspaceMatch) {
      const classId = workspaceMatch[1];
      const membership = requireClass(user, classId);

      if (method === 'GET') {
        const workspace = loadWorkspace(classId);
        let data = sanitizeWorkspace(workspace.data);
        let version = workspace.version;
        if (data && membership.role === 'student') {
          const ensured = ensureStudentInWorkspace(data, user);
          if (ensured.changed) {
            saveWorkspace(classId, ensured.data, version + 1);
            version += 1;
          }
          data = { ...ensured.data, currentStudentId: user.id, role: 'student' };
        }
        json(res, 200, { data, version, role: membership.role });
        return;
      }

      if (method === 'PUT') {
        const body = await readJson(req);
        if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
          throw new HttpError(400, 'Workspace data must be a JSON object.');
        }
        const safeData = sanitizeWorkspace(body.data);
        const serialized = JSON.stringify(safeData);
        if (Buffer.byteLength(serialized) > MAX_WORKSPACE) {
          throw new HttpError(413, 'Workspace exceeds the 5 MB limit.');
        }
        const workspace = loadWorkspace(classId);

        if (membership.role === 'teacher') {
          const requested = Number.isInteger(body.version) ? body.version : 0;
          if (requested !== workspace.version) {
            json(res, 409, {
              error: 'Another change was saved first. Reload the classroom and try again.',
              code: 'version_conflict',
              data: workspace.data,
              version: workspace.version,
            });
            return;
          }
          saveWorkspace(classId, safeData, workspace.version + 1);
          broadcast(classId, { type: 'workspace', version: workspace.version + 1, actor: user.id });
          json(res, 200, { data: safeData, version: workspace.version + 1 });
          return;
        }

        if (!workspace.data) {
          throw new HttpError(409, 'The teacher has not opened this classroom yet.', 'workspace_missing');
        }
        const merged = sanitizeWorkspace(mergeStudentWorkspace(workspace.data, safeData, user));
        saveWorkspace(classId, merged, workspace.version + 1);
        broadcast(classId, { type: 'workspace', version: workspace.version + 1, actor: user.id });
        json(res, 200, { data: merged, version: workspace.version + 1 });
        return;
      }
    }

    const gradeMatch = pathname.match(/^\/api\/classes\/([^/]+)\/assignments\/([^/]+)\/grade$/);
    if (gradeMatch && method === 'POST') {
      checkRate(user.id, 'grade', 30, 60_000);
      const classId = decodeURIComponent(gradeMatch[1]);
      const assignmentId = decodeURIComponent(gradeMatch[2]);
      requireClass(user, classId);
      const workspace = loadWorkspace(classId);
      const data = workspace.data;
      const assignment = Array.isArray(data?.assignments)
        ? data.assignments.find((entry) => entry.id === assignmentId)
        : null;
      if (!assignment) throw new HttpError(404, 'Assignment not found in this classroom.');
      const tests = Array.isArray(assignment.tests) ? assignment.tests : [];
      if (tests.length === 0) throw new HttpError(400, 'This assignment has no tests.');
      const body = await readJson(req);
      if (typeof body.code !== 'string' || body.code.length === 0) throw new HttpError(400, 'Code is required.');
      if (body.code.length > MAX_CODE) throw new HttpError(413, 'Code exceeds the 100 KB limit.');
      const language = assignment.language;
      if (!['pseudocode', 'python', 'c', 'cpp'].includes(language)) {
        throw new HttpError(400, 'Unsupported assignment language.');
      }

      let outcomes = [];
      let maxScore = 100;
      if (language === 'pseudocode') {
        const parsed = parseGrader(body.code, 'pseudocode');
        const errors = parsed.diagnostics.filter((entry) => entry.severity === 'error');
        if (errors.length > 0) {
          outcomes = [
            {
              testId: 'syntax',
              name: 'Syntax',
              passed: false,
              expected: [],
              actual: [],
              message: `Line ${errors[0].line}: ${errors[0].message}`,
            },
          ];
          maxScore = 0;
        } else {
          const result = gradeGrader(parsed.program, tests);
          outcomes = result.outcomes;
          maxScore = result.score;
        }
      } else {
        for (const test of tests) {
          const expected = normalizeOutputLines(Array.isArray(test.expectedOutput) ? test.expectedOutput : []);
          const execution = executeCode(language, body.code, Array.isArray(test.inputs) ? test.inputs.join('\n') : '');
          const actual = normalizeOutputLines(execution.stdout ? execution.stdout.split('\n') : []);
          let message = null;
          if (!execution.ok) {
            message = `Compile/run error: ${(execution.stderr || 'the program did not finish').trim().slice(0, 500)}`;
          } else if (test.expectedVariables && Object.keys(test.expectedVariables).length > 0) {
            message = 'Variable checks are not available for native programs. Use pseudocode for variable tests.';
          } else if (JSON.stringify(expected) !== JSON.stringify(actual)) {
            message = `Expected output ${JSON.stringify(expected)} but got ${JSON.stringify(actual)}.`;
          }
          outcomes.push({
            testId: test.id,
            name: test.name,
            passed: message === null,
            expected,
            actual,
            message: message ?? 'Passed',
          });
        }
        const passedCount = outcomes.filter((entry) => entry.passed).length;
        maxScore = outcomes.length > 0 ? Math.round((100 * passedCount) / outcomes.length) : 0;
      }

      const passed = outcomes.length > 0 && outcomes.every((entry) => entry.passed);
      audit(classId, user.id, 'assignment.grade', assignmentId);
      json(res, 200, {
        passed,
        score: maxScore,
        outcomes,
        mode: 'server',
        language,
        gradedAt: new Date().toISOString(),
      });
      return;
    }

    if (pathname === '/api/execute' && method === 'POST') {
      checkRate(user.id, 'execute', 20, 60_000);
      const body = await readJson(req);
      const language = body.language;
      if (!['python', 'c', 'cpp'].includes(language)) {
        throw new HttpError(400, 'Language must be python, c or cpp.');
      }
      if (typeof body.code !== 'string' || body.code.length === 0) {
        throw new HttpError(400, 'Code is required.');
      }
      if (body.code.length > MAX_CODE) throw new HttpError(413, 'Code exceeds the 100 KB limit.');
      const stdin = typeof body.stdin === 'string' ? body.stdin.slice(0, 16 * 1024) : '';
      const result = executeCode(language, body.code, stdin);
      json(res, 200, result);
      return;
    }

    if (pathname === '/api/ai/chat' && method === 'POST') {
      checkRate(user.id, 'ai', 30, 60_000);
      const body = await readJson(req);
      const messages = Array.isArray(body.messages) ? body.messages : null;
      if (!messages || messages.length === 0 || messages.length > 20) {
        throw new HttpError(400, 'Provide between 1 and 20 messages.');
      }
      const clean = [];
      for (const message of messages) {
        if (!message || !['system', 'user', 'assistant'].includes(message.role)) {
          throw new HttpError(400, 'Invalid message role.');
        }
        if (typeof message.content !== 'string' || message.content.length === 0 || message.content.length > 8000) {
          throw new HttpError(400, 'Each message must contain 1–8000 characters.');
        }
        clean.push({ role: message.role, content: message.content });
      }
      try {
        const answer = await aiChat(clean, typeof body.model === 'string' ? body.model : undefined);
        json(res, 200, answer);
      } catch {
        throw new HttpError(502, 'The classroom AI provider is unavailable.', 'ai_unavailable');
      }
      return;
    }

    throw new HttpError(404, 'Not found.');
  }

  async function handler(req, res) {
    const origin = req.headers.origin;
    if (origin) {
      const allow = corsOrigins.includes('*') ? '*' : corsOrigins.includes(origin) ? origin : null;
      if (allow) {
        res.setHeader('Access-Control-Allow-Origin', allow);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
        res.setHeader('Access-Control-Max-Age', '86400');
      }
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      await route(req, res, url);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof HttpError) {
        json(res, error.status, { error: error.message, ...(error.code ? { code: error.code } : {}) });
      } else {
        console.error('[lowe] request failed', error);
        json(res, 500, { error: 'Internal server error.' });
      }
    }
  }

  return {
    handler,
    db,
    config: {
      dataDir,
      staticDir,
      serveStatic,
      aiBaseUrl,
      aiModel,
      executor,
      corsOrigins,
    },
    close() {
      for (const subscribers of eventStreams.values()) {
        for (const response of subscribers) {
          try {
            response.end();
          } catch {
            // already closed
          }
        }
      }
      eventStreams.clear();
      db.close();
    },
  };
}






















