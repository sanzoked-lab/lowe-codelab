# Lowe CodeLab

**An intelligent visual programming classroom — smart whiteboard, handwriting and shape recognition, multi-language conversion, a step-through logic visualizer, lessons, auto-graded assignments and class analytics.**

Built as a mobile-first web app with **Next.js 16 · React 19 · TypeScript**, static-exported and offline-first, with an optional self-hosted cloud classroom. Light and dark themes.

**Live classroom:** [www.loweweb.com/codelab](https://www.loweweb.com/codelab/) · **Static mirror:** [sanzoked-lab.github.io/lowe-codelab](https://sanzoked-lab.github.io/lowe-codelab/) · [Source](https://github.com/sanzoked-lab/lowe-codelab) · [Report an issue](https://github.com/sanzoked-lab/lowe-codelab/issues)

![Lowe CodeLab dashboard](docs/screens/dashboard-dark.png)

---

## What is inside

| Area | What it does |
| --- | --- |
| **Teacher Studio** | SmartBoard canvas, lesson builder with six block types, assignment builder with auto-grading tests, roster, join code, announcements, class analytics |
| **Lowe Campus theme** | Cream paper, brick-red seal, gold and jade accents, warm maroon ink and Nunito, with matching logo, PWA colors and full light/dark modes |
| **Formula Studio** | Write a formula and an increment; generate a complete loop program with execution output, variables, iteration details, step-by-step explanation and one-click handoff to the Code Lab |
| **Cloud classroom** | Optional self-hosted backend: real accounts, multiple classes, join codes, real-time SSE sync, password changes/revocation, account deletion, audit log, server-side native execution and managed AI |
| **Native execution** | Compile and run C, C++ and Python on the classroom server with timeouts and output limits; the browser stays on the safe interpreter by default |
| **Server-side grading** | When connected, assignment submissions are graded on the classroom server from the class's stored tests; the browser still gives instant local feedback |
| **Account security** | Password change, sign-out-everywhere, account deletion, revoked sessions, login rate limits; teachers create and switch between multiple classes |
| **Student Lab** | Interactive lesson player, quizzes with explanations, coding challenges with hints and tests, assignments, XP, streaks, progress charts |
| **SmartBoard** | Pen/eraser, shape recognition with geometric correction, single-stroke handwriting recognition, handwriting → code, **automatic repair/format completion for pseudocode, Python, C and C++** (missing structure, THEN/DO, colons/indentation, main/includes, braces/semicolons, brackets, quotes, PRINT/print, value defaults) with colored corrections, short hover notes and a clear **Repair & Run** button |
| **Conversion Engine** | Pseudocode ⇄ Python ⇄ C ⇄ C++ ⇄ Flowchart. The source is repaired first, every generated target is re-parsed and validated, and the result cannot be applied if it is invalid. Changing the target converts immediately; the Code Lab **Convert to** control rewrites the editor and switches language directly. |
| **Logic Visualizer** | Executes the program in a safe interpreter and shows every step: current line, variables (with change animation), call stack, output, playback controls |
| **Flowcharts** | Build a diagram from input/output/process/decision/while steps, or generate one live from code; both produce executable pseudocode |
| **AI Tutor** | On-device explanation, static review, Socratic hints and quizzes. Optional direct OpenAI-compatible model, or a server-managed classroom model |
| **Curriculum packages** | Export lessons and assignments as a portable JSON package, import them as drafts, and print/save any lesson as a PDF |
| **Premium UI** | Lowe Campus cream / brick-red / gold / jade design system with Nunito, matching logo and PWA colors, fluid typography, motion, glass surfaces and responsive light + dark themes |
| **Installable & offline** | PWA manifest + service worker: the app shell and assets load offline after one visit; data stays in the browser until you opt into a cloud classroom |

## Screenshots

| Dashboard | Logic Visualizer |
| --- | --- |
| ![Dashboard](docs/screens/dashboard-dark.png) | ![Visualizer](docs/screens/lab-visualizer.png) |

| Conversion studio | SmartBoard |
| --- | --- |
| ![Conversion](docs/screens/conversion-studio.png) | ![SmartBoard](docs/screens/smartboard.png) |

| Lesson player | Assignment passed |
| --- | --- |
| ![Lesson](docs/screens/lesson-player.png) | ![Assignment](docs/screens/assignment-passed.png) |

| Flowchart | Mobile |
| --- | --- |
| ![Flowchart](docs/screens/flowchart.png) | ![Mobile](docs/screens/mobile-home.png) |

| Flowchart builder | Cloud classroom |
| --- | --- |
| ![Flowchart builder](docs/screens/flowchart-builder.png) | ![Cloud classroom student](docs/screens/cloud-student.png) |

| SmartBoard auto-repair | Cloud classes |
| --- | --- |
| ![Auto-repair](docs/screens/repair-teacher.png) | ![Cloud classes](docs/screens/cloud-classes.png) |

| Classroom | Settings |
| --- | --- |
| ![Classroom](docs/screens/classroom.png) | ![Settings](docs/screens/settings.png) |

| Formula Studio | AI generator |
| --- | --- |
| ![Formula Studio](docs/screens/formula-studio.png) | ![AI generator](docs/screens/ai-generator.png) |

---

## Quick start

Requirements: **Node.js 20.9+** for the app; **Node.js 22.13+** for the optional cloud server. Optional for full engine verification: `gcc`, `g++` and `python` on `PATH`.

```bash
git clone https://github.com/sanzoked-lab/lowe-codelab.git
cd lowe-codelab
npm install
npm run dev
```

Open <http://localhost:3000>. No account, API key or database is required.

### Optional cloud classroom

```bash
npm run build
npm run server
```

The server hosts the app and API at <http://localhost:4310>. In the app open **Settings → Cloud classroom**, create a teacher account, copy the join code, then register students with that code. See [server/README.md](server/README.md) for Docker, HTTPS, AI and security guidance.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Static export to `out/` |
| `npm test` | Vitest engine suites (language, runtime, flowchart, sketch, AI, integration) |
| `npm run test:server` | Backend API tests (auth, classes, SSE, sync, security, execution, AI proxy) |
| `npm run backup:server` | Online SQLite backup of the cloud classroom |
| `npm run server` | Run the optional cloud classroom server |
| `npm run typecheck` | Strict TypeScript check |
| `npm run verify` | Typecheck + tests + production build |
| `npm run verify:all` | Typecheck + unit + server + production build |
| `npm run test:e2e` | Playwright browser tests (desktop, mobile, Firefox, WebKit) |
| `npm run test:e2e -- --project=desktop` | Browser tests on desktop only |

For local Playwright runs the configured default uses the installed Microsoft Edge (`PLAYWRIGHT_CHANNEL=msedge` can be set; CI installs Chromium). To test the exported site instead of the dev server:

```bash
npm run build
python -m http.server 4173 -d out
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:4173'   # PowerShell
npm run test:e2e
```

---

## Architecture

```text
app/
  layout.tsx             metadata, fonts, pre-paint theme boot
  page.tsx               SPA mount
  globals.css            design system (tokens, layout, components, motion)
components/
  App.tsx                shell, routing, theme, command palette
  screens/               Home, Lab, Lessons, Lesson, Assignments, Assignment,
                         Classroom, Progress, Settings
  lab/                   Converter, Visualizer, Tutor, NativeRunner
  settings/              Cloud classroom connection and sync
  formula/               Formula Studio
  flowchart/             visual flowchart authoring
  SmartBoard.tsx         pointer ink, shape + handwriting recognition
  LessonBuilder.tsx      six block types, AI outline drafting
  AssignmentBuilder.tsx  tests + starter code
  CodeEditor.tsx         gutter, tab handling, scroll sync
  CodeBlock.tsx          syntax-highlighted read-only code
  FlowchartView.tsx      SVG flowchart rendering + zoom
lib/
  lang/                  lexers/parsers → shared AST → generators
  lang/repair.ts         SmartBoard pseudocode auto-repair + short hover explanations
  formula/               formula + increment → complete loop program + execution details
  runtime/               interpreter, trace capture, grading
  flowchart/             AST → laid-out flowchart graph; flowchart builder → pseudocode
  sketch/                shape fitting, Ramer–Douglas–Peucker, $1 recognizer
  ai/                    explanations, reviews, tutor, prompt→program, lesson outlines
  cloud/                 API client and cloud sync store
  curriculum/            portable lesson/assignment packages
  data/                  seed data, localStorage store, selectors
  router.ts              hash router (static-export friendly)
server/
  app.mjs                Node HTTP API, SQLite, auth, workspace merge, execution, grading, AI proxy
  generated/grader.mjs   bundled pseudocode grader for server-side assignment marking
  server.mjs             CLI entry
  test/                  node:test API suite
public/
  sw.js                  service worker: offline shell + static asset cache
tests/                   Vitest suites
e2e/                     Playwright specs
```

The app runs fully client-side. The optional cloud server adds accounts and sync without changing the offline-first default.

### Conversion engine

All four languages parse into one intermediate representation (`lib/lang/ast.ts`) and every target is generated from it. This means a single set of semantics powers conversion, execution, flowcharts and grading.

- **Pseudocode** — `START`/`STOP`, `DECLARE`/`SET`, `INPUT`, `PRINT`, `IF`/`ELSE IF`/`ELSE`/`ENDIF`, `WHILE`/`ENDWHILE`, `FOR … TO … STEP`/`ENDFOR`, `FUNCTION`/`RETURN`/`ENDFUNCTION`, arrays, compound assignment, comparisons, `AND`/`OR`/`NOT`, comments.
- **Python** — assignments, `input()`/`int(input())`, `print`, `if`/`elif`/`else`, `while`, `for … in range(...)`, `def`/`return`, lists and indexing, booleans, comments.
- **C and C++** — `main`, includes (stripped and regenerated), scalar and array declarations, `printf`/`scanf`, `cout`/`cin`, `if`/`else if`/`else`, `while`, `for`, functions and `return`.

Unsupported constructs (pointers, classes, structs, imported modules, comprehensions, and some string operations in C) produce **line-numbered diagnostics** instead of silently broken code. The app labels generated code as reviewable and shows warnings in the Conversion studio.

Numbers use `double` in generated C/C++ with `%g`/stream formatting so integer and decimal results behave like the pseudocode and Python semantics. Modulo is lowered to `fmod`. The generated code is compiled with real `gcc`/`g++` in the test suite.

### Runtime and grading

The Logic Visualizer never uses `eval` or runs native binaries. It walks the AST with:

- step budget (default 10,000; 5,000 in the Lab) and a recursion-depth cap,
- typed `INPUT` values, array reference semantics, function scopes, break/continue,
- a snapshot of variables and output for every executed statement,
- precise runtime errors with a source line.

Assignments grade by running each test case in the same interpreter and comparing stdout line-by-line plus optional final variable assertions.

### SmartBoard recognition

No uploads, no ML service:

- **Shapes** — resampling, bounding-box and closure metrics, Ramer–Douglas–Peucker corner detection, axis/angle checks. Closed shapes must have 3–4 dominant corners; ellipses are separated by radial variance. Arrowheads are detected near line endpoints.
- **Handwriting** — the classic **$1 Unistroke Recognizer**: 64-point resampling, scale/translate normalization, indicative-angle rotation, and a rotation search against built-in templates for A–Z, 0–9 and common coding symbols. Write **one character per stroke**, in capitals, lifting the pen between characters.

Recognition is geometric and deterministic, so it is fast and privacy-preserving. It is not a full OCR engine: cursive and multi-stroke glyphs are out of scope, and a symbol that scores low should be redrawn.

### AI tutor

Three modes:

1. **On-device (default)** — deterministic, offline explanations, complexity estimates, static code review with rule-based findings, Socratic hints, predict-the-output quizzes, prompt-to-pseudocode for common classroom exercises, and lesson-outline generation. It never claims to have run code and never gives away a full solution on the first hint.
2. **Direct remote (optional)** — Settings → AI model accepts any OpenAI-compatible `baseUrl`, model name and key. Requests go directly from the browser; the key stays in `localStorage`. If the endpoint fails, the tutor falls back to the on-device engine.
3. **Classroom AI (cloud)** — when connected to a classroom server, the server proxies Ollama or any OpenAI-compatible provider. The provider key stays server-side, and the teacher can switch it off per browser. The bundled server is verified against local Ollama models.

---

## Data, privacy and accounts

The app is **offline-first by default**. Lessons, classes, submissions, XP and drawings live in the browser's `localStorage` under `lowe-codelab:data:v1` until you explicitly connect a classroom server. There is no tracking.

The optional self-hosted server adds:

- **Real accounts** — scrypt-hashed passwords and signed 7-day bearer tokens.
- **Classes and join codes** — teacher-created classes with 6-character codes.
- **Shared sync** — the class workspace is versioned; teacher writes replace the snapshot, student writes merge only that student's progress, submissions, activity and student card. Learners cannot overwrite lessons or other students.
- **Server-side native execution** — C, C++, Python with a 5-second timeout and 32 KB output cap.
- **Managed AI** — provider credentials stay on the server.

Privacy notes:

- Cloud is opt-in; disconnecting leaves the local copy untouched.
- A teacher's OpenAI-compatible API key is stripped before any workspace upload, on both client and server.
- Browser tokens are stored in `localStorage`; use HTTPS and trusted devices.
- Student progress and submissions are reported by the browser. This is a classroom tool, not an exam-grade trusted assessment system.
- Clearing site data resets the local workspace. Use **Settings → Export** for a backup and **Import** to restore.

See [server/README.md](server/README.md) for the security model and limitations.

## Deployment

`next.config.mjs` uses `output: 'export'`. The included **Deploy to GitHub Pages** workflow builds with `GITHUB_PAGES=true`, which sets `basePath=/lowe-codelab`, then publishes `out/`.

To deploy your own fork:

1. Push to `main`.
2. Repository **Settings → Pages → Source: GitHub Actions**.
3. The workflow publishes to `https://<owner>.github.io/lowe-codelab/`.

For a custom domain or root deployment, remove `GITHUB_PAGES` from the workflow build step and point the domain/DNS at Pages. The domain and its DNS records must be owned by you; the repository cannot create them.

### Self-hosted cloud

The full classroom (static app + API + SQLite + native execution + AI proxy) can be hosted as one Node process:

```bash
docker compose up --build -d
# or pull the published multi-arch image:
docker run -p 4310:4310 -v lowe-data:/app/server/data \
  -e AUTH_SECRET=<long-random-secret> \
  ghcr.io/sanzoked-lab/lowe-codelab:latest
```

Set `AUTH_SECRET`, `AI_BASE_URL`, `AI_MODEL` and `CORS_ORIGINS` in `.env`. The image builds the frontend, installs Python/gcc/g++, persists SQLite in a volume, and serves everything on port 4310. See [server/README.md](server/README.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/LOWEWEB.md](docs/LOWEWEB.md), [docs/PILOT.md](docs/PILOT.md) and [docs/PRIVACY.md](docs/PRIVACY.md).

GitHub Actions publishes the image to GHCR on `main` and version tags. The Docker image was built and run locally; accounts, static app, Python, C and Ollama were verified inside the container.

## Testing and verification

- **Vitest** covers parsers, generators, round-trips, the interpreter and trace semantics, grading, flowcharts, flowchart authoring, shape recognition, handwriting, the AI engine, formula generation, curriculum packages, remote config, and end-to-end engine smoke tests — **309 tests across 27 files**.
- **Backend** — **14 `node:test` API tests** cover health, auth, duplicate accounts, token checks, teacher/student join codes, multiple classes, workspace permissions and merge behavior, SSE live updates, password revocation, account deletion, audit entries, AI-key stripping, Python and C execution, server-side assignment grading, request limits, static serving and CORS.
- **Real compilers** — generated C (`gcc -std=c11`) and C++ (`g++ -std=c++17`) are compiled and executed; generated Python runs under `python`. Tests skip gracefully if a tool is absent.
- **Playwright** exercises dashboard, theme, roles, command palette, running/visualising/converting code, flowcharts, SmartBoard shape + handwriting + automatic code repair across pseudocode, Python, C and C++, Formula Studio, the visual flowchart builder, lesson quiz, assignment submission, teacher authoring, roster changes, settings, cloud registration/join/real-time sync/native execution/multi-class/password change, mobile layouts, Firefox and WebKit — **29 browser checks** when the cloud E2E server is configured, plus **2 production-only checks** (static export and offline reload).
- **Docker** — production image built, started, and verified for static serving, registration, Python, C and Ollama; Compose configuration validated.
- **Hosted** — live at [www.loweweb.com/codelab](https://www.loweweb.com/codelab/) behind Caddy with real Ollama; live Playwright checks passed for registration, sync, native execution, password changes, automatic repair and server-graded assignments.
- **Accessibility** — axe-core WCAG 2 A/AA scan on five key pages with zero serious/critical violations; keyboard focus trapping in dialogs and a skip link.
- **Dependency audit** — `npm audit --omit=dev` reports 0 vulnerabilities on the shipped stack (Next 16.5.1 / React 19).
- Run the client with `npm run verify`, the backend with `npm run test:server`, and browsers with `npm run test:e2e`.

## Known limitations

- Browser execution is still a safe interpreter by default. Native C/C++/Python requires the optional cloud server.
- The bundled `local` executor is process isolation, not a hostile-code sandbox. Use Docker mode on an isolated host for untrusted classes.
- Handwriting recognition is single-stroke and case-insensitive (uppercase templates). Multi-stroke cursive OCR is not implemented.
- Flowcharts of `break`/`continue`/`return` are approximate.
- Cloud sync is real-time over SSE with a polling fallback; the UI supports multiple classes and switching. Password changes and “sign out everywhere” revoke old sessions; forgotten passwords still need an email/SMTP reset flow.
- Assignment submissions are graded on the classroom server when connected, but XP/progress snapshots are still reported by the browser. Do not use this build as a high-stakes assessment system.
- The UI is English-only. The printed lesson layout is print-ready, but there is no LMS/Common Cartridge importer.
- The hosted cloud runs at loweweb.com/codelab. GitHub Pages hosts a static mirror only; app-store wrappers still need developer accounts and signing certificates.
- The AI tutor is a teaching aid. Always run the code and the tests.

## Roadmap

- Multi-stroke handwriting and cursive/symbol OCR
- French/localised UI and full manual WCAG audit
- Email-based password reset (SMTP) and server-side XP/progress authority
- LMS/Common Cartridge import and richer PDF worksheets
- Capacitor/App Store and Play Store wrappers (requires signing accounts and native SDKs)

## Verification report

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for the exact commands, test counts, compiler runs and browser checks used for this release.

## License

MIT © 2026 Lowe Tekam. See [LICENSE](LICENSE).













