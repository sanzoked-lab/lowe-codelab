# Verification report — Lowe CodeLab 1.1.0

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
| Playwright | 1.49+ using Microsoft Edge 159 |
| GCC / G++ | 16.2.0 (MinGW-W64 UCRT) |
| Python | 3.13.12 |

## Commands and results

| Check | Command | Result |
| --- | --- | --- |
| Strict types | `npm run typecheck` | 0 errors |
| Unit / engine suite | `npm test` | **266 tests passed**, 21 files, 0 failed |
| Production static export | `npm run build` | Success, 4 static routes |
| GitHub Pages base path | `GITHUB_PAGES=true npm run build` + server | Success; assets resolve under `/lowe-codelab/` |
| Browser suite — desktop + mobile | `npx playwright test` | **14 UI tests passed**, 0 failed (2 production-only checks skipped) |
| Static-export browser test | `PLAYWRIGHT_BASE_URL=… npx playwright test e2e/static.spec.ts` | Passed (boot, run code, manifest + icon 200) |
| Offline PWA test | `PLAYWRIGHT_BASE_URL=… npx playwright test e2e/offline.spec.ts` | Passed (service worker, online reload, then real offline reload) |
| Production dependency audit | `npm audit --omit=dev` | **0 vulnerabilities** |

### What the unit suite covers

- Pseudocode, Python, C and C++ parsers, including malformed input and error recovery
- Every source→target conversion of the four built-in samples (4 × 4 matrix)
- Round-trips through the interpreter (same observable output)
- Real compilation: generated C (`gcc -std=c11`), C++ (`g++ -std=c++17`) and Python execution via stdin
- Interpreter semantics: functions, recursion, arrays, loops, break/continue, input errors, step budget
- Assignment grading, hidden tests and variable assertions
- Flowchart layout: decisions, joins, loop back-edges, valid edge endpoints
- Shape recognition: line, arrow, rectangle, ellipse, diamond, triangle, freeform
- Handwriting ($1 recognizer): O/0, V, L, S, custom templates, confidence monotonicity
- AI engine: explanations, complexity, reviews, tutor hints, prompt→pseudocode, lesson outlines, remote client
- Every lesson code/flowchart example parses, executes with advertised output, and converts/compiles for C, C++ and Python
- Store progression: quiz completion bonus, lesson-edit recalculation, no duplicate XP, API-key redaction
- Formula Studio: formula + increment compilation, repeat/while modes, compound assignments, formatted output, variable-collision avoidance, live execution details and conversion/execution in all four targets

### What the browser suite covers

1. Dashboard loads, dark↔light theme toggles, teacher↔student switch, no page errors
2. Command palette (Ctrl+K) searches lessons and navigates
3. Code Lab: edit pseudocode, run with stdin, output `11`, trace variables, convert to Python, render flowchart, ask the tutor for a hint
4. SmartBoard: draw a rectangle and snap it (98% confidence), clear, handwrite an `L` and insert it into the editor
5. Lesson player: mark a text block complete, answer a quiz correctly, see saved progress
6. Assignment: solve "Sum of Two Numbers", run auto-grading, submit, see "Passed with 100%"
7. Teacher: create + publish a lesson and see it as a student
8. Teacher: create + publish an assignment and see it as a student
9. Teacher: add a student to the roster and verify the count
10. Settings: light theme + reduced motion toggle
11. Mobile (Pixel 7): dashboard and Code Lab usable with no horizontal overflow
12. Mobile: drawer navigation reaches the lesson library
13. Formula Studio: write a formula + increment, see generated code and live details, open it in the Code Lab, and visualise the execution
14. Mobile Formula Studio: live generation and details with no horizontal overflow

Production-only checks:

15. Static export boots under the GitHub Pages /lowe-codelab/ base path and runs code
16. After one online visit, the app reloads with the browser set offline

Screenshots from these runs are in [`docs/screens/`](screens/).

## Feature evidence map

| Feature | Evidence |
| --- | --- |
| Conversion engine | 16 conversions tested per run + compile/run with real toolchains |
| Logic visualizer | Interpreter trace snapshots unit-tested; browser test steps through variables |
| Flowcharts | Layout unit tests + browser SVG render |
| SmartBoard shapes | 15 unit tests + browser rectangle snap |
| Handwriting | 10 unit tests + browser `L` recognition and insert |
| Lessons / quizzes / challenges | Seed content + browser lesson flow + completion unit tests + all examples compiled |
| Assignments / auto-grading | Grade unit tests + browser submission at 100% |
| Classroom | Roster/analytics selectors + browser add-student flow |
| AI tutor | 55 AI unit tests + browser hint and prompt-to-program flow |
| Formula Studio | 10 formula-engine tests + browser live-generation/handoff flow |
| Offline / PWA | Service worker + real offline reload in Playwright |
| Themes / responsiveness | Browser light/dark + mobile overflow checks |
| Security | 0 production audit vulnerabilities; no `eval`/`new Function` in runtime |

## Deliberate limitations

- Browser execution is a safe AST interpreter, not native execution of arbitrary code. Compilation is verified in tests/CI.
- Supported language subset is classroom-focused; pointers, structs, classes and imports produce diagnostics.
- Handwriting is single-stroke and uppercase; it is not a full OCR engine.
- Flowchart → code import is not supported; flowcharts are generated from code.
- Data is browser-local (no server auth/sync). The data layer is isolated for a future backend.
- Remote AI is opt-in and depends on a user-supplied OpenAI-compatible endpoint/CORS.

## Deployment

- Repository: <https://github.com/sanzoked-lab/lowe-codelab>
- Live site: <https://sanzoked-lab.github.io/lowe-codelab/>
- Workflow: `.github/workflows/deploy.yml` (typecheck → tests → static export with `/lowe-codelab` base path → GitHub Pages)
- CI: `.github/workflows/ci.yml` (typecheck, 266 unit tests, build, Playwright with Chromium)




