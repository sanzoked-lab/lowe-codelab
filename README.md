# Lowe CodeLab

**An intelligent visual programming classroom — smart whiteboard, handwriting and shape recognition, multi-language conversion, a step-through logic visualizer, lessons, auto-graded assignments and class analytics.**

Built as a mobile-first web app with **Next.js 16 · React 19 · TypeScript**, static-exported, offline-first, with light and dark themes.

[Live demo](https://sanzoked-lab.github.io/lowe-codelab/) · [Source](https://github.com/sanzoked-lab/lowe-codelab) · [Report an issue](https://github.com/sanzoked-lab/lowe-codelab/issues)

![Lowe CodeLab dashboard](docs/screens/dashboard-dark.png)

---

## What is inside

| Area | What it does |
| --- | --- |
| **Teacher Studio** | SmartBoard canvas, lesson builder with six block types, assignment builder with auto-grading tests, roster, join code, announcements, class analytics |
| **Formula Studio** | Write a formula and an increment; generate a complete loop program with execution output, variables, iteration details, step-by-step explanation and one-click handoff to the Code Lab |
| **Student Lab** | Interactive lesson player, quizzes with explanations, coding challenges with hints and tests, assignments, XP, streaks, progress charts |
| **SmartBoard** | Pen/eraser, shape recognition with geometric correction (line, arrow, rectangle, ellipse, diamond, triangle), single-stroke handwriting recognition, handwriting → code |
| **Conversion Engine** | Pseudocode ⇄ Python ⇄ C ⇄ C++, with line-anchored diagnostics for anything that cannot be translated safely |
| **Logic Visualizer** | Executes the program in a safe interpreter and shows every step: current line, variables (with change animation), call stack, output, playback controls |
| **Flowcharts** | Generated live from code: decisions with Yes/No branches, loops with back edges, merge points, zoom, clickable nodes |
| **AI Tutor** | On-device explanation, static review, Socratic hints and quizzes. Optional connection to any OpenAI-compatible model |
| **Premium UI** | Navy / electric blue / violet / cyan design system, fluid typography, motion, glass surfaces, responsive down to small phones, light + dark themes |
| **Installable & offline** | PWA manifest + service worker: the app shell and assets load offline after one visit; classroom data never leaves the device |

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

| Classroom | Settings |
| --- | --- |
| ![Classroom](docs/screens/classroom.png) | ![Settings](docs/screens/settings.png) |

| Formula Studio | AI generator |
| --- | --- |
| ![Formula Studio](docs/screens/formula-studio.png) | ![AI generator](docs/screens/ai-generator.png) |

---

## Quick start

Requirements: **Node.js 20.9+** (developed on Node 26), npm. Optional for full engine verification: `gcc`, `g++` and `python` on `PATH`.

```bash
git clone https://github.com/sanzoked-lab/lowe-codelab.git
cd lowe-codelab
npm install
npm run dev
```

Open <http://localhost:3000>. No account, API key or database is required.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Static export to `out/` |
| `npm test` | Vitest engine suites (language, runtime, flowchart, sketch, AI, integration) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run verify` | Typecheck + tests + production build |
| `npm run test:e2e` | Playwright browser tests (desktop + mobile) |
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
  lab/                   Converter, Visualizer, Tutor
  SmartBoard.tsx         pointer ink, shape + handwriting recognition
  LessonBuilder.tsx      six block types, AI outline drafting
  AssignmentBuilder.tsx  tests + starter code
  CodeEditor.tsx         gutter, tab handling, scroll sync
  CodeBlock.tsx          syntax-highlighted read-only code
  FlowchartView.tsx      SVG flowchart rendering + zoom
lib/
  lang/                  lexers/parsers → shared AST → generators
  formula/               formula + increment → complete loop program + execution details
  runtime/               interpreter, trace capture, grading
  flowchart/             AST → laid-out flowchart graph
  sketch/                shape fitting, Ramer–Douglas–Peucker, $1 recognizer
  ai/                    explanations, reviews, tutor, prompt→program, lesson outlines
  data/                  seed data, localStorage store, selectors
  router.ts              hash router (static-export friendly)
public/
  sw.js                  service worker: offline shell + static asset cache
tests/                   Vitest suites
e2e/                     Playwright specs
```

Everything runs client-side. The static export can be hosted on GitHub Pages, any CDN or a school intranet.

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

Two modes:

1. **On-device (default)** — deterministic, offline explanations, complexity estimates, static code review with rule-based findings, Socratic hints, predict-the-output quizzes, prompt-to-pseudocode for common classroom exercises, and lesson-outline generation. It never claims to have run code and never gives away a full solution on the first hint.
2. **Remote (optional)** — Settings → AI model accepts any OpenAI-compatible `baseUrl`, model name and key. Requests go directly from the browser; the key stays in `localStorage`. If the endpoint fails, the tutor falls back to the on-device engine.

---

## Data, privacy and accounts

This build is intentionally **serverless and offline-first**. Lessons, classes, submissions, XP and drawings are stored in the browser's `localStorage` under `lowe-codelab:data:v1`. Nothing is uploaded, and there is no tracking.

Consequences you should know:

- Works on one device/browser. Use **Settings → Export** for a JSON backup and **Import** to restore or move it.
- Clearing site data resets the workspace.
- There is no real authentication or multi-device sync. The data layer is isolated in `lib/data/store.ts`; swap it for an API when you add a backend.

## Deployment

`next.config.mjs` uses `output: 'export'`. The included **Deploy to GitHub Pages** workflow builds with `GITHUB_PAGES=true`, which sets `basePath=/lowe-codelab`, then publishes `out/`.

To deploy your own fork:

1. Push to `main`.
2. Repository **Settings → Pages → Source: GitHub Actions**.
3. The workflow publishes to `https://<owner>.github.io/lowe-codelab/`.

For a custom domain or root deployment, remove `GITHUB_PAGES` from the workflow build step.

## Testing and verification

- **Vitest** covers parsers, generators, round-trips, the interpreter and trace semantics, grading, flowcharts, shape recognition, handwriting, the AI engine, formula generation, remote config, and end-to-end engine smoke tests — **266 tests across 21 files**.
- **Real compilers** — generated C (`gcc -std=c11`) and C++ (`g++ -std=c++17`) are compiled and executed; generated Python runs under `python`. Tests skip gracefully if a tool is absent.
- **Playwright** exercises dashboard, theme, roles, command palette, running/visualising code, conversion, flowcharts, SmartBoard shape + handwriting, Formula Studio, lesson quiz, assignment submission, teacher lesson/assignment creation, roster changes, settings, and mobile layouts — **14 UI tests**, screenshots included.
- **Production-only checks** cover the static export under `/lowe-codelab/` and a real offline reload powered by the service worker.
- **Dependency audit** — `npm audit --omit=dev` reports 0 vulnerabilities on the shipped stack (Next 16.5.1 / React 19).
- Run the whole thing with `npm run verify`, then `npm run test:e2e`.

## Known limitations

- Interactive browser execution is interpreted, not native. The engine supports a classroom subset; pointers, classes, structs and module imports are rejected with diagnostics.
- C string handling is limited to fixed buffers and simple input/output; complex string manipulation is flagged.
- Handwriting recognition is single-stroke and case-insensitive (uppercase templates).
- Flowcharts of `break`/`continue`/`return` are approximate.
- Classroom data is local; there is no server-side account system.
- The AI tutor is a teaching aid. Always run the code and the tests.

## Roadmap

- Optional backend (auth, classes, sync, server-side compile sandbox)
- Multi-stroke handwriting and symbol palette training
- Flowchart-first authoring (draw → edit → generate code)
- PDF/printable lesson export and LMS import
- Per-student assignment feedback threads

## Verification report

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for the exact commands, test counts, compiler runs and browser checks used for this release.

## License

MIT © 2026 Lowe Tekam. See [LICENSE](LICENSE).

