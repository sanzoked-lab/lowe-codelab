# Verification report — Lowe CodeLab 1.7.0

Date: 2026-12-14

This is the evidence behind the release: what was executed, on what stack, and what it proved.

## Environment

| Tool | Version |
| --- | --- |
| Node.js | 26.13.1 |
| npm | 11.20.0 |
| Next.js | 16.5.1 (Turbopack) |
| React | 19.2.0 |
| TypeScript | 5.7 |
| Vitest | 2.1.9 |
| Playwright | 1.49+ |
| Browsers | Microsoft Edge 162, Firefox 162, WebKit 27.2 |
| GCC / G++ | 16.2.0 (MinGW-W64 UCRT) |
| Python | 3.13.12 |
| Local model | Ollama + qwen2.5:0.5b / qwen2.5:3b |

## Commands and results

| Check | Command | Result |
| --- | --- | --- |
| Strict types | `npm run typecheck` | 0 errors |
| Unit / engine suite | `npm test` | **309 tests passed**, 27 files, 0 failed |
| Backend API suite | `npm run test:server` | **14 tests passed**, 0 failed |
| Production static export | `npm run build` | Success, 4 static routes |
| GitHub Pages base path | `GITHUB_PAGES=true npm run build` + static server | Success; assets resolve under `/lowe-codelab/` |
| Browser suite — desktop, mobile, Firefox, WebKit | `npx playwright test` with `CLOUD_E2E_URL` | **29 passed**, 2 production-only checks skipped |
| Cloud end-to-end | `npx playwright test e2e/cloud.spec.ts` | Teacher + student accounts, join code, shared lessons, real-time progress sync, multi-class create/switch, password change, native Python execution, server-graded assignment |
| Hosted deployment | Playwright against `https://www.loweweb.com/codelab/` | Live static app, cloud registration/sync/native execution/grading, automatic repair, conversion, password change; Ollama live |
| Repair-first conversion | `npx playwright test e2e/convert-flowchart.spec.ts` | Incomplete source repaired, Flowchart generated, Python target validated and applicable; Convert to rewrites the editor and switches language |
| SmartBoard auto-repair | `npx playwright test e2e/repair.spec.ts` | Pseudocode structure completion; colored lines; teacher/student hover notes; explicit Repair & Run button for Python and C |
| Production Docker image | `docker build -f server/Dockerfile` + `docker run` | Built, started; static app, health, account registration, password revocation, Python execution and Ollama verified |
| Accessibility | `npx playwright test e2e/a11y.spec.ts` | 5 pages, axe WCAG 2 A/AA: **0 serious/critical violations** |
| Lowe Campus theme | Light/dark screenshots + axe scan | Cream paper, brick-red seal, gold, jade, warm maroon ink, Nunito; matching logo/icon/PWA colors; 0 serious/critical violations |
| Real classroom AI | server `/api/ai/chat` against Ollama | Response `CLASSROOM OK` in 2.55s |
| Static-export browser test | `PLAYWRIGHT_BASE_URL=… npx playwright test e2e/static.spec.ts` | Passed |
| Offline PWA test | `PLAYWRIGHT_BASE_URL=… npx playwright test e2e/offline.spec.ts` | Passed (real offline reload) |
| Production dependency audit | `npm audit --omit=dev` | **0 vulnerabilities** |

### What the unit suite covers

- Pseudocode, Python, C and C++ parsers, malformed input and error recovery
- Every source→target conversion of the four built-in samples (4 × 4 matrix)
- Round-trips through the interpreter (same observable output)
- Real compilation: generated C (`gcc -std=c11`), C++ (`g++ -std=c++17`) and Python via stdin
- Interpreter semantics: functions, recursion, arrays, loops, break/continue, input errors, step budget
- Assignment grading, hidden tests and variable assertions
- Flowchart layout and flowchart-builder → pseudocode generation, including nested decisions and loops
- Shape recognition and `$1` handwriting, custom templates, confidence monotonicity
- AI engine, remote client, formula generation, curriculum packages
- Every lesson code/flowchart example parses, executes with advertised output, and converts/compiles
- Store progression: completion bonus, lesson-edit recalculation, no duplicate XP, API-key redaction
- Backend: auth, class join codes, multi-class, workspace merge, SSE events, password revocation, account deletion, audit, AI-key stripping, execution limits, server-side grading
- SmartBoard repair: structural completion, delimiter fixes, PRINT inference, safe value defaults, short student details; Python indentation/colons/pass/defaults; C/C++ main/includes/braces/semicolons/indentation

### What the browser suite covers

1. Dashboard loads, dark↔light theme toggles, teacher↔student switch, no page errors
2. Command palette (Ctrl+K) searches lessons and navigates
3. Code Lab: edit pseudocode, run with stdin, output `11`, trace variables, convert to Python, render flowchart, ask the tutor for a hint
4. SmartBoard: draw a rectangle and snap it, clear, handwrite an `L` and insert it
5. Lesson player: complete a block, answer a quiz correctly, see saved progress
6. Assignment: solve, auto-grade, submit, see "Passed with 100%"
7. Teacher: create + publish a lesson and see it as a student
8. Teacher: create + publish an assignment and see it as a student
9. Teacher: add a student to the roster and verify the count
10. Settings: light theme + reduced motion toggle
11. Formula Studio: formula + increment, live code, details, handoff, visualisation
12. Cloud: register a teacher, create a class, capture the join code; register a student with it; student sees shared lessons; real-time progress sync reaches the teacher; multi-class create/switch works; password change keeps the session; teacher runs Python natively on the server
13. Flowchart builder: edit a decision, see generated code and diagram, open it in the Code Lab
14. Mobile: dashboard and Code Lab without horizontal overflow
15. Mobile: drawer navigation reaches the lesson library
16. Mobile: Formula Studio without horizontal overflow
17. Firefox: core learning flow
18. WebKit: core learning flow
19–23. axe WCAG 2 A/AA scans on dashboard, Code Lab, Formula Studio, lesson library and settings

Production-only checks:

- Static export boots under the GitHub Pages `/lowe-codelab/` base path and runs code
- After one online visit, the app reloads with the browser set offline

Screenshots are in [`docs/screens/`](screens/).

## Feature evidence map

| Feature | Evidence |
| --- | --- |
| Conversion engine | 16 conversions tested per run + compile/run with real toolchains |
| Logic visualizer | Interpreter trace snapshots unit-tested; browser test steps through variables |
| Flowcharts | Layout unit tests + visual builder round-trip + browser SVG render |
| Flowchart → code | Builder unit tests (nested decisions, loops, execution) + browser handoff |
| SmartBoard shapes | 15 unit tests + browser rectangle snap |
| SmartBoard repair | 20 unit tests across pseudocode/Python/C/C++ including i++ handling + browser teacher/student, explicit button and reported i++ flow |
| Handwriting | 10 unit tests + browser `L` recognition and insert |
| Formula Studio | 10 formula-engine tests + browser live-generation/handoff flow |
| Lessons / quizzes / challenges | Seed content + browser flow + completion unit tests + examples compiled |
| Assignments / grading | Grade unit tests + browser submission at 100% + server grading API and live cloud submission |
| Accounts / classes / join codes | 13 backend tests + browser teacher/student registration |
| Shared sync / permissions | Backend merge tests + browser shared lesson visibility |
| Native execution | Python and C backend tests + browser server execution |
| Classroom AI | Mock-provider backend test + real Ollama request + browser path |
| Real-time sync | SSE backend test + browser teacher/student live progress check |
| Multi-class | Backend create/list test + browser create/switch flow |
| Account security | Backend password revocation, logout-all and deletion tests + browser password-change flow |
| Audit log | Backend teacher audit endpoint test |
| Docker / GHCR | Image built and run; GHCR workflow publishes multi-arch image |
| Curriculum packages | 5 unit tests + export/import UI |
| Print / PDF | Print stylesheet + lesson Print button |
| Accessibility | 5 axe scans + focus-trapped dialogs + skip link |
| Cross-browser | Firefox and WebKit Playwright projects |
| Cloud security | AI key stripped client/server; scrypt; bearer tokens with revocation; login/execute/AI rate limits; audit log |
| Offline / PWA | Service worker + real offline reload |
| Themes / responsiveness | Browser light/dark + mobile overflow checks |
| Dependency audit | 0 production vulnerabilities |

## Deliberate limitations

- The browser still runs the safe AST interpreter; native execution requires the optional cloud server.
- The bundled `local` executor is process isolation, not a hostile-code sandbox. Production use needs Docker or an isolated host.
- Handwriting is single-stroke, uppercase and not a full OCR/cursive engine.
- Automatic repair is conservative and heuristic; flat Python with ambiguous block boundaries should be reviewed. Conversions are re-parsed and invalid targets cannot be applied, but this is syntax validation, not a formal proof of semantic equivalence. The UI is English-only; the axe scan is automated, not a full manual WCAG audit.
- Cloud is self-hosted. GitHub Pages hosts only the static app. A public Node host, HTTPS, custom domain DNS and app-store signing accounts are external resources.
- Assignment submissions are server-graded when connected; XP/progress snapshots remain client-reported. This is not a high-stakes assessment system.
- Sync is live over SSE with a polling fallback; multiple classes per teacher are supported.
- Forgotten passwords still need an email/SMTP reset flow; password change requires the current password.
- Flowcharts of `break`/`continue`/`return` are approximate.

## Deployment

- Repository: <https://github.com/sanzoked-lab/lowe-codelab>
- Live static app: <https://sanzoked-lab.github.io/lowe-codelab/>
- Frontend workflow: `.github/workflows/deploy.yml` (typecheck → tests → static export with `/lowe-codelab` → Pages)
- CI: `.github/workflows/ci.yml` (client verify, Node 24 backend tests, Chromium/Firefox/WebKit browser tests)
- Hosted: <https://www.loweweb.com/codelab/> (Caddy + Node 24 + Ollama); see [LOWEWEB.md](LOWEWEB.md)
- Cloud: `npm run server`, `docker compose up --build -d`, or the GHCR image; see [server/README.md](../server/README.md) and [DEPLOYMENT.md](DEPLOYMENT.md)
- Pilot/privacy: [PILOT.md](PILOT.md), [PRIVACY.md](PRIVACY.md)













