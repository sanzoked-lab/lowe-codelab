# Lowe CodeLab Cloud Classroom

Optional self-hosted backend that adds real accounts, multiple classes, join codes, real-time shared workspace sync, sandboxed native execution, account security, an audit log, and a managed AI tutor to the static frontend.

The static app remains fully usable offline. Cloud is opt-in from **Settings → Cloud classroom**.

## Requirements

- Node.js **22.13+** (uses the built-in `node:sqlite`; CI and Docker use Node 24). On 22.13+ the module is available without the old `--experimental-sqlite` flag.
- Python 3 for `python` execution
- `gcc` / `g++` for C and C++ execution
- Optional: Ollama or any OpenAI-compatible endpoint for classroom AI
- Optional: Docker for the packaged deployment

## Run locally

```bash
# from the repository root
npm install
npm run build          # produces out/
npm run server         # http://localhost:4310
```

The server serves the built app and the API on the same origin at `http://localhost:4310`.

For frontend development:

```bash
npm run dev -- --port 3107
# in another terminal:
npm run server
```

In the app: **Settings → Cloud classroom**, leave the server URL blank if the server is serving the app, otherwise enter `http://localhost:4310`. Create a teacher account, copy the join code, then create student accounts with that code.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4310` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `server/data` | SQLite database and generated secret |
| `AUTH_SECRET` | persisted random secret | HMAC key for bearer tokens; set explicitly in production |
| `STATIC_DIR` | `out` | Built static frontend |
| `SERVE_STATIC` | `true` | Set `false` for API-only deployment |
| `CORS_ORIGINS` | `*` | Comma-separated allowed origins; restrict to your frontend origin |
| `AI_BASE_URL` | `http://127.0.0.1:11434/v1` | OpenAI-compatible base URL |
| `AI_MODEL` | `qwen2.5:3b` | Model name |
| `AI_API_KEY` | empty | Provider key, kept server-side |
| `EXECUTOR` | `local` | `local` or `docker` |
| `PYTHON_BIN` | `python` on Windows, `python3` elsewhere | Python interpreter |
| `DOCKER_PYTHON_IMAGE` | `python:3.12-alpine` | Docker mode image |
| `DOCKER_GCC_IMAGE` | `gcc:13` | Docker mode image |

## API

All protected routes use `Authorization: Bearer <token>`.

```
POST   /api/auth/register        {email,password,name,role,className?|joinCode?}
POST   /api/auth/login           {email,password}
PUT    /api/auth/password        {currentPassword,newPassword}
POST   /api/auth/logout-all      {password}
DELETE /api/auth/account         {password}
GET    /api/me
GET    /api/classes
POST   /api/classes              {name}            teacher only
POST   /api/classes/join         {joinCode}
GET    /api/classes/:id/members  teacher only
GET    /api/classes/:id/audit    teacher only (last 100 events)
GET    /api/classes/:id/events   Server-Sent Events for live updates
GET    /api/classes/:id/workspace
PUT    /api/classes/:id/workspace {data,version}
POST   /api/classes/:id/assignments/:assignmentId/grade {code}  server-side grading
POST   /api/execute              {language:'python'|'c'|'cpp',code,stdin?}
POST   /api/ai/chat              {messages:[{role,content}]}
GET    /api/health
```

Student workspace writes are merged server-side: a learner can update only their own progress, submissions, activity, and student card. Lessons, assignments, the classroom and other students are preserved. Teacher writes replace the whole class snapshot with optimistic version checks (`409 version_conflict`).

## Security model

- Passwords: scrypt, per-user salt, constant-time comparison.
- Tokens: HMAC-SHA256, 7-day expiry. No cookies; bearer tokens are stored in the browser's localStorage.
- SQL is parameterized; workspace JSON is size-limited (5 MB).
- Execution: temp directory, no shell interpolation, 5 second timeout, 32 KB output cap, request rate limits.
- AI: provider key stays on the server; the browser only receives the answer.

**Important:** the default `local` executor is process isolation, not a hostile-code sandbox. Run the server in a disposable container/VM with a low-privilege account, and use `EXECUTOR=docker` on a host with Docker available for stronger isolation. Never expose the server without HTTPS and a reverse proxy you trust. For school use, set `CORS_ORIGINS` to the exact frontend origin and rotate `AUTH_SECRET` deliberately (rotating signs everyone out).

## Docker

```bash
# .env
AUTH_SECRET=<long random value>
AI_BASE_URL=http://host.docker.internal:11434/v1
AI_MODEL=qwen2.5:3b
CORS_ORIGINS=https://your-frontend.example

docker compose up --build -d
```

The image builds the static frontend, installs Python and gcc/g++, and persists SQLite in the `lowe-data` volume. To run without Docker, use a process manager (systemd, NSSM, PM2) behind Caddy/nginx with TLS.

## Server-side grading

The server grades assignment submissions from the tests stored in the class workspace. Pseudocode is evaluated by the bundled safe interpreter (`server/generated/grader.mjs`); Python, C and C++ use the bounded native executor. Variable assertions are supported for pseudocode only. Rebuild the bundle after changing the language engine:

```bash
npm run build:grader
```

The browser uses the server result on submission when connected; it still grades locally for instant feedback.

## Backups

The database is `DATA_DIR/lowe.db` (plus WAL files). Stop the server or use SQLite's online backup, then copy the file. Workspaces are JSON snapshots inside the `workspaces` table; accounts and classes are relational tables.

## Limitations

- A full browser sign-in token is stored locally; use a trusted device and HTTPS.
- Password reset is self-service (current password required) or account deletion; there is no email-based “forgot password” flow until SMTP is configured.
- Assignment submissions are server-graded when connected, but XP/progress snapshots are still client-reported. Native variable assertions are not supported.
- The bundled `local` executor is not a hostile-code sandbox; use Docker/isolated hosts for untrusted code.
- The GitHub Pages deployment does not include this server. Cloud requires hosting the Node process somewhere with persistent disk; a public host, custom domain and app-store accounts are external resources.






