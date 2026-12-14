# Classroom pilot runbook

Goal: run one real class for two weeks and collect evidence before adding more features.

## Scope

- One teacher, one class, 10–20 students.
- One device per student where possible; shared devices are acceptable.
- Teacher uses the cloud server; students can keep working offline if the network drops.
- Native execution and classroom AI are optional. Disable them if the school has not approved them.

## Before day 1

1. **Host the server** with HTTPS and a persistent disk (see [DEPLOYMENT.md](DEPLOYMENT.md)).
2. Set a unique `AUTH_SECRET`; restrict `CORS_ORIGINS` to the real frontend origin.
3. Create the teacher account and one test student account. Verify join, sync, native execution and AI (if enabled).
4. Take a baseline backup with `npm run backup:server` and store it off the server.
5. Share the [privacy note](PRIVACY.md) and the guardian consent template below.
6. Prepare a paper fallback: the same lesson can be taught without the cloud server.

## Two-week plan

| Day | Activity | Evidence to collect |
| --- | --- | --- |
| 1 | Teacher creates the class, shares the join code, students sign in | Join success rate, time to first lesson |
| 2–3 | Pseudocode lesson + Code Lab; run and visualise a loop | Completion, runtime errors, trace usage |
| 4 | SmartBoard shape/handwriting activity | Recognition success, teacher corrections |
| 5 | Formula Studio: formula + increment → code | Time saved, clarity of details |
| 6–7 | Assignment with auto-grading | Pass rate, attempts, grading disputes |
| 8 | Cloud sync check: two devices, student progress visible to teacher | Sync latency, conflicts |
| 9 | Native run for C/Python (if approved) | Compile/run success, timeouts |
| 10 | Review, export curriculum, backup | Retro notes, bug list |

## Success measures

- At least 90% of students can join and open a lesson unaided.
- At least 80% of lessons run without a blocking error.
- Sync visible within 2 seconds during normal use.
- No lost submissions; every reported loss has a reproducible cause.
- Teacher reports the tool saves preparation or feedback time.

## Stop conditions

Pause the pilot and restore the last backup if:

- accounts or class data appear across the wrong class;
- a student can overwrite another student's work;
- the server is exposed without HTTPS or with a default secret;
- native execution is enabled for untrusted users on a shared host without Docker isolation.

## Guardian consent template

> **Lowe CodeLab classroom pilot — information and consent**
>
> Your child will use Lowe CodeLab, a classroom programming tool, during [dates]. The teacher creates a class account. The service stores the student's name, school email (or class username), lesson progress, submitted code and class activity. It does not collect advertising data or sell data. The class is hosted at [server URL] by [school/provider]. Data is retained for [retention period] and can be deleted by the teacher or by contacting [contact].
>
> The AI tutor may be enabled. It receives the student's question and the current code snippet to produce a hint. It does not need the student's real name. [Enable/disable as appropriate.]
>
> I consent to my child participating: ☐ Yes ☐ No
>
> Guardian name: ____________________  Signature: ____________________  Date: __________
>
> Student name: ____________________  Class: ____________________

This template is not legal advice; adapt it to local requirements.

## Feedback questions

1. What did you do in the tool today?
2. What was confusing or slow?
3. Did the code/flowchart/AI help you understand the idea?
4. Did anything disappear or appear in the wrong place?
5. What would you remove or change?

## After the pilot

- Export the curriculum and take a final backup.
- Review the audit log and support notes.
- Decide whether to expand native execution/AI, localise the interface, or invest in handwriting recognition.
